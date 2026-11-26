import {readFile,writeFile} from 'node:fs/promises';
import {JsonRpcProvider,Contract,FetchRequest,keccak256,formatEther} from 'ethers';
const root=new URL('../',import.meta.url);
const deployment=JSON.parse(await readFile(new URL('deployments/xlayer-testnet.json',root),'utf8'));
const artifact=JSON.parse(await readFile(new URL('src/contract.json',root),'utf8'));
const request=new FetchRequest('https://testrpc.xlayer.tech/terigon');
// Use Node's native fetch so standard environment proxy settings are respected.
request.getUrlFunc=async req=>{
 const response=await fetch(req.url,{method:req.method,headers:req.headers,body:req.body,signal:AbortSignal.timeout(30000)});
 return{statusCode:response.status,statusMessage:response.statusText,headers:Object.fromEntries(response.headers),body:new Uint8Array(await response.arrayBuffer())};
};
const rpc=new JsonRpcProvider(request,1952,{staticNetwork:true});
const k=new Contract(deployment.contract,artifact.abi,rpc);
const fundingHash='0xb64b8066e29f2bf824b8c453df40bcf3cdc3ce5a33c9cfad0ede90fd9b076477';
const claimHash='0x18e6b47100cd330cef101c99fa7cb3999b7a43f03cd9d79e7624daa93ecfa6bc';
const secondWallet='0x79dc01646AAB3da363Bf9b42B9d4cDB710693a62';
const secondClaimHash='0xc33d32e97985a575ae2d8affeb92bf2e4dfa6284e3a7a006674348434e8f2e17';
const assert=(ok,message)=>{if(!ok)throw Error(message)};
try{
 const [network,code,funding,claim,c,balance,reserved]=await Promise.all([rpc.send('eth_chainId',[]),rpc.getCode(deployment.contract),rpc.getTransactionReceipt(fundingHash),rpc.getTransactionReceipt(claimHash),k.getCampaign(0),k.balanceOf(deployment.deployer),k.reservedTokens()]);
 assert(BigInt(network)===1952n,'Unexpected network');
 assert(keccak256(code)===deployment.runtimeKeccak256,'Deployed bytecode does not match');
 for(const receipt of [funding,claim])assert(receipt?.status===1&&receipt.to?.toLowerCase()===deployment.contract.toLowerCase(),'Missing or unsuccessful campaign transaction');
 const events=receipt=>receipt.logs.filter(l=>l.address.toLowerCase()===deployment.contract.toLowerCase()).flatMap(l=>{try{return[k.interface.parseLog(l)]}catch{return[]}});
 const created=events(funding).find(e=>e?.name==='CampaignCreated');
 const claimed=events(claim).find(e=>e?.name==='RewardClaimed');
 assert(created?.args.id===0n&&created.args.total===100n*10n**18n,'Funding event mismatch');
 assert(claimed?.args.id===0n&&claimed.args.amount===5n*10n**18n&&claimed.args.recipient.toLowerCase()===deployment.deployer.toLowerCase(),'Claim event mismatch');
 assert(c.count===20n&&c.claimed>=1n&&await k.hasClaimed(0,deployment.deployer),'Claim state mismatch');
 let duplicateBlocked=false;
 try{await k.claim.staticCall(0,{from:deployment.deployer})}catch(e){duplicateBlocked=e?.revert?.name==='Unavailable'||e?.data===k.interface.getError('Unavailable').selector}
 assert(duplicateBlocked,'Duplicate claim was not rejected as expected');
 const [secondReceipt,secondBalance,secondHasClaimed]=await Promise.all([rpc.getTransactionReceipt(secondClaimHash),k.balanceOf(secondWallet),k.hasClaimed(0,secondWallet)]);
 assert(secondWallet.toLowerCase()!==deployment.deployer.toLowerCase(),'Second wallet must be distinct');
 assert(secondReceipt?.status===1&&secondReceipt.to?.toLowerCase()===deployment.contract.toLowerCase(),'Second claim receipt is unsuccessful');
 const secondEvent=events(secondReceipt).find(e=>e?.name==='RewardClaimed');
 assert(secondEvent?.args.id===0n&&secondEvent.args.amount===5n*10n**18n&&secondEvent.args.recipient.toLowerCase()===secondWallet.toLowerCase(),'Second claim event mismatch');
 assert(secondHasClaimed&&c.claimed>=2n,'Second wallet claim state mismatch');
 let secondDuplicateBlocked=false;
 try{await k.claim.staticCall(0,{from:secondWallet})}catch(e){secondDuplicateBlocked=e?.revert?.name==='Unavailable'||e?.data===k.interface.getError('Unavailable').selector}
 assert(secondDuplicateBlocked,'Second wallet duplicate claim was not rejected');
 const report={verifiedAt:new Date().toISOString(),chainId:1952,contract:deployment.contract,campaignId:'0',title:c.title,fundingTransaction:fundingHash,claimTransaction:claimHash,fundedTokens:'100',tokensPerClaim:'5',claimLimit:20,claimsObserved:Number(c.claimed),claimant:deployment.deployer,claimantAlsoCreator:true,claimantBalance:formatEther(balance),reservedTokens:formatEther(reserved),duplicateClaimBlocked:duplicateBlocked,secondWalletVerification:'verified',secondWallet,secondClaimTransaction:secondClaimHash,secondWalletBalance:formatEther(secondBalance),secondWalletDuplicateClaimBlocked:secondDuplicateBlocked,tapeoutPublication:'not-published'};
 if(process.argv.includes('--record'))await writeFile(new URL('deployments/xlayer-testnet-smoke.json',root),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report,null,2));
}finally{rpc.destroy()}

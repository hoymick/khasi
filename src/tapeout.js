import {Interface,getAddress,isAddress,ZeroAddress} from 'ethers';
export const TAPEOUT={chainId:196,rpc:'https://rpc.xlayer.tech',factory:'0x1f09DAeFA827f02CBb40967cc91b259763760761',explorer:'https://www.okx.com/web3/explorer/xlayer'};
const factoryABI=new Interface(['function cpuCount() view returns(uint256)','function cpuAt(uint256) view returns(address)']);
const circuitABI=new Interface(['function ownerOf(uint256) view returns(address)']);
const tag=/\n\n\[khasi:tapeout:v1:(0|[1-9]\d{0,8}):([1-9]\d{0,19})\]$/;
export function circuitInput(processor,circuit){
 const p=String(processor).trim(),c=String(circuit).trim();
 if(!/^(0|[1-9]\d{0,8})$/.test(p)||!/^([1-9]\d{0,19})$/.test(c))throw Error('Enter a processor number (0 or higher) and a circuit ID (1 or higher).');
 return{processor:p,circuit:c};
}
export function splitCircuitMessage(message){const s=String(message),m=s.match(tag);return{message:m?s.slice(0,m.index):s,reference:m?{processor:m[1],circuit:m[2]}:null};}
export function attachCircuitMessage(message,reference){
 if(String(message).includes('[khasi:tapeout:'))throw Error('The message contains a reserved circuit-reference marker.');
 if(!reference)return String(message);
 const r=circuitInput(reference.processor,reference.circuit),out=String(message)+`\n\n[khasi:tapeout:v1:${r.processor}:${r.circuit}]`;
 if(new TextEncoder().encode(out).length>1200)throw Error('Shorten the message to leave room for the circuit reference.');
 return out;
}
export async function readTapeOutCircuit({processor,circuit,creator='',fetcher=fetch}){
 const r=circuitInput(processor,circuit);
 if(creator&&!isAddress(creator))throw Error('Enter a valid creator wallet address.');
 let id=0;
 async function call(method,params){
  const response=await fetcher(TAPEOUT.rpc,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params}),signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('X Layer data is temporarily unavailable. Retry the ownership check.');
  const data=await response.json();
  if(data.error||typeof data.result!=='string')throw Error(method==='eth_call'?'This processor or circuit could not be read. Check the IDs and try again.':'Unable to verify X Layer data.');
  return data.result;
 }
 if(BigInt(await call('eth_chainId',[]))!==196n)throw Error('The circuit data source is not X Layer mainnet.');
 const block=await call('eth_blockNumber',[]);if(!/^0x[0-9a-f]+$/i.test(block))throw Error('Unable to pin the X Layer block.');
 const read=(to,data)=>call('eth_call',[{to,data},block]);
 const count=factoryABI.decodeFunctionResult('cpuCount',await read(TAPEOUT.factory,factoryABI.encodeFunctionData('cpuCount')))[0];
 if(BigInt(r.processor)>=count)throw Error('This processor number is not registered in the X Layer TapeOut factory.');
 const address=getAddress(factoryABI.decodeFunctionResult('cpuAt',await read(TAPEOUT.factory,factoryABI.encodeFunctionData('cpuAt',[r.processor])))[0]);
 if(address===ZeroAddress)throw Error('The registered processor address is empty.');
 const owner=getAddress(circuitABI.decodeFunctionResult('ownerOf',await read(address,circuitABI.encodeFunctionData('ownerOf',[r.circuit])))[0]);
 if(owner===ZeroAddress)throw Error('This circuit has no current owner.');
 return{chainId:196,factory:TAPEOUT.factory,processorNumber:r.processor,processorContract:address,circuitId:r.circuit,owner,creator:creator?getAddress(creator):null,creatorMatches:creator?owner.toLowerCase()===creator.toLowerCase():null,blockNumber:BigInt(block).toString(),checkedAt:new Date().toISOString()};
}

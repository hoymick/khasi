import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {build} from 'esbuild';
import {isAddress,getAddress} from 'ethers';
import {inlineFontCss} from './font-css.mjs';

// No credentials or backend code belong in the onchain upload.
const deployed=JSON.parse(fs.readFileSync('deployments/xlayer-testnet.json','utf8'));
const candidate=process.env.KHASI_TESTNET_CONTRACT||deployed.contract||null;
if(candidate&&!isAddress(candidate))throw Error('KHASI_TESTNET_CONTRACT must be a valid testnet contract address.');
const contract=candidate?getAddress(candidate):null;
const out='deweb/dist';
fs.mkdirSync(out,{recursive:true});
const css=inlineFontCss(fs.readFileSync('src/style.css','utf8'));
const bundle=await build({entryPoints:['src/app.js'],bundle:true,minify:true,format:'iife',write:false,target:'es2022',legalComments:'none',define:{KHASI_DEWEB:'true',KHASI_DEWEB_CONTRACT:JSON.stringify(contract)}});
let js=bundle.outputFiles[0].text;
new vm.Script(js,{filename:'deweb-app.js'});
// Require elimination of every server-only auth path from this build.
if(js.includes('/api/auth/')||js.includes('/api/config'))throw Error('DeWEB build still depends on same-origin backend routes.');
let html=fs.readFileSync('src/index.html','utf8')
  .replace('<link rel="stylesheet" href="style.css">',()=>`<style>${css}</style>`)
  .replace('<script src="app.js"></script>',()=>`<script>${js.replace(/<\/script/gi,'<\\/script')}</script>`);
if(/<script\b[^>]*\bsrc\s*=/i.test(html)||/<link\b[^>]*rel=["']stylesheet/i.test(html)||/url\(\s*["']?https?:/i.test(html))throw Error('DeWEB code or style references external assets.');
const bytes=Buffer.from(html);
const hash=createHash('sha256').update(bytes).digest('hex');
fs.writeFileSync(path.join(out,'index.html'),bytes);
const manifest={format:'khasi-deweb-upload-v1',status:'prepared-not-published',hostingChainId:196,rewardChainId:1952,testnetContract:contract,entry:'index.html',fallback:'index.html',files:[{path:'index.html',contentType:'text/html;charset=utf-8',bytes:bytes.length,sha256:'0x'+hash,chunkSize:24000,chunkCount:Math.ceil(bytes.length/24000)}],externalData:['https://testrpc.xlayer.tech/terigon','https://rpc.xlayer.tech'],externalNavigation:['https://khasi.hoymick240.workers.dev/#profile','https://web3.okx.com/xlayer/faucet/xlayerfaucet','https://www.okx.com/web3/explorer/xlayer-test'],publication:{processorContract:null,circuitId:null,container:null,onchainName:null,transactionHashes:[]}};
fs.writeFileSync('deweb/upload-manifest.json',JSON.stringify(manifest,null,2)+'\n');
console.log(`DeWEB upload prepared: ${bytes.length} bytes, ${manifest.files[0].chunkCount} chunks; SHA-256 ${hash}. Not published.`);

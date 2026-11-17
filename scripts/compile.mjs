import fs from 'node:fs';
import solc from 'solc';
const input={language:'Solidity',sources:{'KhasiTestnet.sol':{content:fs.readFileSync('contracts/KhasiTestnet.sol','utf8')}},settings:{optimizer:{enabled:true,runs:200},evmVersion:'paris',outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}}};
const output=JSON.parse(solc.compile(JSON.stringify(input)));for(const e of output.errors||[])console.error(e.formattedMessage);if(output.errors?.some(e=>e.severity==='error'))process.exit(1);
const c=output.contracts['KhasiTestnet.sol'].KhasiTestnet;
const artifact={abi:c.abi,bytecode:'0x'+c.evm.bytecode.object,runtimeBytecode:'0x'+c.evm.deployedBytecode.object,compiler:solc.version()};
fs.writeFileSync('src/contract.json',JSON.stringify(artifact));console.log('Compiled KhasiTestnet:',c.evm.bytecode.object.length/2,'bytes');

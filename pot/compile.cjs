const solc=require('solc'),fs=require('fs');
const input={language:'Solidity',sources:{'KhasiPot.sol':{content:fs.readFileSync('KhasiPot.sol','utf8')}},settings:{optimizer:{enabled:true,runs:200},evmVersion:'paris',outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}}};
const out=JSON.parse(solc.compile(JSON.stringify(input)));
(out.errors||[]).forEach(e=>console.log(e.severity,e.formattedMessage));
const c=out.contracts['KhasiPot.sol'].KhasiPot;
fs.writeFileSync('KhasiPot.json',JSON.stringify({abi:c.abi,bytecode:'0x'+c.evm.bytecode.object,compiler:'solc 0.8.28',optimizer:{runs:200},evmVersion:'paris'},null,1));
console.log('bytecode bytes',c.evm.bytecode.object.length/2);

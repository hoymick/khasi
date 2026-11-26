export async function faucetStatus(rpc,contract,address){
  const [next,block]=await Promise.all([contract.nextFaucetAt(address),rpc.getBlock('latest')]);
  if(!block||!Number.isSafeInteger(Number(block.timestamp)))throw Error('Unable to read the testnet faucet status. Try again shortly.');
  const availableAt=Number(next),remaining=Math.max(0,availableAt-Number(block.timestamp));
  return{availableAt,remaining};
}
export const faucetWait=seconds=>seconds<60?`${Math.ceil(seconds)} sec`:`${Math.ceil(seconds/60)} min`;

// Some wallets wrap a faucet revert in a generic internal RPC error.
export async function mintFaucet(rpc, contract, address){
  function checkCooldown(status){
    if(status.remaining>0)throw Error('The faucet is available again in '+faucetWait(status.remaining)+'.');
  }
  const [status,balance]=await Promise.all([faucetStatus(rpc,contract,address),rpc.getBalance(address)]);
  checkCooldown(status);
  if(balance===0n)throw Error('Get test OKB from the official X Layer faucet to cover gas.');
  try{return await contract.faucet();}
  catch(error){
    const code=Number((error?.info?.error||error?.error||error)?.code);
    if(code===-32603){
      const latest=await faucetStatus(rpc,contract,address).catch(()=>null);
      if(latest)checkCooldown(latest);
      throw Error('The wallet could not submit the mint. Check your test OKB balance and wallet activity before retrying.');
    }
    throw error;
  }
}

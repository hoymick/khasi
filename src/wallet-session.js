// Keep wallet events scoped to the selected provider. Never prompt from refresh.
export function createWalletSession({isAddress,getAddress,onChange=()=>{}}){
  let provider=null,address=null,status='disconnected',epoch=0,revision=0,pending=null;
  let listeners=[];
  const snapshot=()=>({provider,address,status});
  const emit=reason=>onChange({...snapshot(),reason});
  const account=accounts=>Array.isArray(accounts)&&isAddress(accounts[0])?getAddress(accounts[0]):null;
  function detach(){for(const [event,handler]of listeners){try{(provider.removeListener||provider.off)?.call(provider,event,handler)}catch{}}listeners=[];}
  function listen(event,handler){if(provider?.on){provider.on(event,handler);listeners.push([event,handler]);}}
  function choose(next){
    if(provider===next)return;
    detach();epoch++;revision++;pending=null;provider=next;address=null;status='disconnected';
    const selected=provider,version=epoch;
    const current=()=>provider===selected&&version===epoch;
    listen('accountsChanged',accounts=>{if(!current())return;revision++;address=account(accounts);status=address?'connected':'disconnected';emit('accounts');});
    listen('chainChanged',()=>{if(!current())return;revision++;emit('chain');void refresh().catch(()=>{});});
    listen('connect',()=>{if(current())void refresh().catch(()=>{});});
    listen('disconnect',()=>{if(!current())return;revision++;address=null;status='disconnected';emit('disconnect');});
  }
  async function refresh(){
    if(!provider)return snapshot();
    const selected=provider,version=epoch,readRevision=revision;
    let accounts;try{accounts=await selected.request({method:'eth_accounts'});}catch(error){if(provider===selected&&epoch===version&&revision===readRevision&&Number(error?.code)===4100){revision++;address=null;status='disconnected';emit('revoked');}throw error;}
    if(provider===selected&&epoch===version&&revision===readRevision){const next=account(accounts);if(next!==address||status!==(next?'connected':'disconnected')){address=next;status=address?'connected':'disconnected';emit('refresh');}}
    return snapshot();
  }
  function connect(next,{renew=false,renewTimeout=12000}={}){
    if(!next||typeof next.request!=='function')return Promise.reject(Error('This wallet is not available. Reopen its extension and try again.'));
    if(pending&&provider===next)return pending;
    choose(next);const selected=provider,version=epoch;status='connecting';emit('connecting');
    let operation;
    operation=(async()=>{
      try{
        if(renew){try{await Promise.race([selected.request({method:'wallet_requestPermissions',params:[{eth_accounts:{}}]}),new Promise(r=>setTimeout(r,renewTimeout))]);}catch(error){if(![-32601,4200,-32603].includes(Number(error?.code)))throw error;}if(provider!==selected||epoch!==version)return snapshot();}
        // Explicit user intent: refresh authorization even when eth_accounts has cached data.
        let accounts=await selected.request({method:'eth_requestAccounts'});
        if(provider!==selected||epoch!==version)return snapshot();
        // Read current permissions after the prompt rather than using an old event.
        const readRevision=revision;
        accounts=await selected.request({method:'eth_accounts'});
        if(provider!==selected||epoch!==version)return snapshot();
        if(readRevision===revision)address=account(accounts);status=address?'connected':'disconnected';
        if(!address)throw Error('No wallet account is available. Unlock your wallet and allow Khasi to connect.');
        revision++;emit('connected');return snapshot();
      }catch(error){if(provider!==selected||epoch!==version)return snapshot();status=address?'connected':'disconnected';emit('error');throw error;}
      finally{if(pending===operation)pending=null;}
    })();pending=operation;return operation;
  }
  // Silent reconnect after a reload: pick the remembered wallet and read eth_accounts only. Never prompts.
  function restore(next){if(!next||typeof next.request!=='function')return Promise.resolve(snapshot());if(provider!==next)choose(next);return refresh();}
  // Disconnect also asks the wallet to forget Khasi's permission, so the next connect shows the account picker
  // instead of silently handing back the old account. Wallets without wallet_revokePermissions just ignore it.
  function disconnect(){const old=provider;detach();epoch++;revision++;pending=null;provider=null;address=null;status='disconnected';emit('local-disconnect');
    try{const r=old?.request?.({method:'wallet_revokePermissions',params:[{eth_accounts:{}}]});if(r&&r.catch)r.catch(()=>{});}catch{}}
  return{connect,refresh,restore,disconnect,snapshot,reauthorize:()=>provider?connect(provider,{renew:true}):Promise.reject(Error('Connect a wallet first.'))};
}

// QA-only owned-resource teardown; importing never allocates a resource.
// Copied from the previously verified virtual-tour lifecycle helper. This new
// driver imports no former browser host or runtime-candidate override.
async function bounded(label, work, timeoutMs) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(work).then(()=>({label,state:'resolved'}),error=>({label,state:'rejected',code:String(error?.code||'CLEANUP_ERROR')})),
      new Promise(resolve=>{timer=setTimeout(()=>resolve({label,state:'timeout',timeoutMs}),timeoutMs);})]);
  } finally {clearTimeout(timer);}
}
export async function closeOwnedVirtualTourPlayback({context,browser,browserServer,server,ownedSockets=new Set(),isBrowserServerClosed=()=>true,
  timeoutMs=5000,listenerTimeoutMs=3000,fallbackTimeoutMs=1500}) {
  const steps=[],ownedStdioBeforeDestroy=[];let destroyedOwnStdio=0,forcedOwnSockets=0;
  if(context)steps.push(await bounded('context.close',()=>context.close(),timeoutMs));
  if(browserServer){
    // The launch owner closes first. A connected Browser.close() merely drops
    // that client, and previously raced the owner's process-close observation.
    const ownerClose=Promise.resolve().then(()=>browserServer.close());
    const orderly=await bounded('ownedBrowserServer.close',()=>ownerClose,timeoutMs);steps.push(orderly);
    const child=browserServer.process(),exited=()=>child.exitCode!==null||child.signalCode!==null;
    if(orderly.state!=='resolved'&&!exited())steps.push(await bounded('ownedBrowserServer.kill',()=>browserServer.kill(),timeoutMs));
    if(!isBrowserServerClosed()&&exited()){
      // Node emits child 'close' only after stdio has closed, after 'exit'. The
      // SDK's owner close event uses that 'close'. Only this exited child owns
      // these streams; no global stdio or foreign process/port is touched.
      for(const[index,stream]of(child.stdio||[]).entries()){
        ownedStdioBeforeDestroy.push({index,present:!!stream,destroyed:stream?.destroyed,readable:stream?.readable,writable:stream?.writable});
        if(stream&&typeof stream.destroy==='function'&&!stream.destroyed){stream.destroy();destroyedOwnStdio++;}
      }
      steps.push(await bounded('ownedBrowserServer.afterExitedOwnStdio',()=>ownerClose,fallbackTimeoutMs));
    }
  }
  if(browser)steps.push(await bounded('browserClient.close',()=>browser.close(),timeoutMs));
  let listenerCloseVerified=!server||!server.listening;
  if(server?.listening){
    const closed=new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    const orderly=await bounded('ownListener.close',()=>closed,listenerTimeoutMs);steps.push(orderly);listenerCloseVerified=orderly.state==='resolved';
    if(!listenerCloseVerified){
      for(const socket of ownedSockets)if(!socket.destroyed){forcedOwnSockets++;socket.destroy();}
      const forced=await bounded('ownListener.afterOwnSocketDestroy',()=>closed,fallbackTimeoutMs);steps.push(forced);listenerCloseVerified=forced.state==='resolved';
    }
  }
  const child=browserServer?.process(),cleanup={ephemeralListenerClosed:!server?.listening,listenerCloseVerified,
    ownSocketsOpen:[...ownedSockets].filter(s=>!s.destroyed).length,chromeClosed:!browser?.isConnected(),
    chromeProcessExited:!child||child.exitCode!==null||child.signalCode!==null,browserServerClosed:!browserServer||isBrowserServerClosed(),
    ...(child&&{ownedChild:{pid:child.pid,exitCode:child.exitCode,signalCode:child.signalCode}}),
    steps,timeouts:steps.filter(s=>s.state==='timeout'),forcedOwnSockets,destroyedOwnStdio,ownedStdioBeforeDestroy,
    cleanupErrors:steps.filter(s=>s.state==='rejected'),application8051_8092Started:false,DBQProviderCalls:0};
  cleanup.verified=cleanup.ephemeralListenerClosed&&cleanup.listenerCloseVerified&&cleanup.ownSocketsOpen===0&&cleanup.chromeClosed&&cleanup.chromeProcessExited&&cleanup.browserServerClosed;
  return cleanup;
}

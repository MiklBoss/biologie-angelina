/* Durable outbox v1. This file contains no server or Google credentials. */
(() => {
  'use strict';
  const APP='biologie-klasse5', CHILD='angelina', DB='family-learning-biologie-v1';
  let connection=null, box=null, status=null, serial=Promise.resolve(), flushFlight=null;
  function exclusive(operation){const next=serial.then(operation);serial=next.catch(()=>{});return next;}
  const opened=new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB,1);
    request.onupgradeneeded=()=>{
      const db=request.result;
      if(!db.objectStoreNames.contains('events'))db.createObjectStore('events',{keyPath:'event_id'});
      if(!db.objectStoreNames.contains('settings'))db.createObjectStore('settings');
    };
    request.onsuccess=()=>{request.result.onversionchange=()=>request.result.close();resolve(request.result);};
    request.onerror=()=>reject(new Error('local_storage_unavailable'));
    request.onblocked=()=>reject(new Error('local_storage_blocked'));
  });
  // Avoid an unhandled rejection before the first lesson or DOM is ready.
  opened.catch(()=>{});
  async function transaction(store,mode,operation){
    const db=await opened;
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(store,mode), request=operation(tx.objectStore(store));let value;
      request.onsuccess=()=>{value=request.result;};
      tx.oncomplete=()=>resolve(value); // Do not acknowledge a local write on request success alone.
      tx.onabort=tx.onerror=()=>reject(new Error('local_write_failed'));
    });
  }
  const all=()=>transaction('events','readonly',s=>s.getAll());
  const put=row=>transaction('events','readwrite',s=>s.put(row));
  const setting=(key,value)=>value===undefined?transaction('settings','readonly',s=>s.get(key)):transaction('settings','readwrite',s=>s.put(value,key));
  async function update(){
    if(!status)return;
    try{
      const rows=await all(), pending=rows.filter(r=>r.status==='pending').length,
        failed=rows.filter(r=>r.status==='failed').length, synced=rows.filter(r=>r.status==='synced').length;
      const last=await setting('last_success');
      status.textContent=`Profil: Angelina · Auf diesem Gerät: ${pending} · Synchronisiert: ${synced} · Senden fehlgeschlagen: ${failed}. `+
        (last?`Letzter erfolgreicher Austausch: ${new Date(last).toLocaleString('de-DE')}. `:'Noch kein erfolgreicher Austausch. ')+
        (!connection?'Noch nicht mit dem Familienserver verbunden. ':'')+
        (failed?'Bitte Verbindung prüfen. Fehler bleiben auf dem Gerät gespeichert.':'');
      const diagnostics=box.querySelector('[data-diagnostics]');
      diagnostics.textContent=rows.filter(r=>r.error).map(r=>`${r.event_id}: ${r.error}`).join('\n');
    }catch{status.textContent='Lokaler Speicher nicht verfügbar. Dieses Ergebnis wurde noch nicht sicher gespeichert. Bitte erneut versuchen.';}
  }
  async function send(path,body,token){
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),8000);
    try{
      const response=await fetch(connection.url+'/'+path,{method:'POST',credentials:'omit',cache:'no-store',
        headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
        body:JSON.stringify(body),signal:controller.signal});
      const data=await response.json().catch(()=>({}));
      if(!response.ok){const error=new Error(/^[a-z_]+$/.test(data.error||'')?data.error:'server_error');error.status=response.status;throw error;}
      return data;
    }finally{clearTimeout(timer);}
  }
  async function performFlush(){
    try{
      connection=await setting('connection');
      if(!connection || !navigator.onLine)return;
      for(const row of (await all()).sort((a,b)=>a.event.device_time.localeCompare(b.event.device_time))){
        if(row.status!=='pending'||row.next_at>Date.now()||row.event.child_id!==connection.child_id)continue;
        try{
          const ack=await send('v1/events',row.event,connection.token);
          if(ack.event_id!==row.event_id||!Number.isFinite(Date.parse(ack.received_at)))throw new Error('invalid_server_ack');
          row.status='synced';row.received_at=ack.received_at;row.error=null;
          await put(row);await setting('last_success',new Date().toISOString());
        }catch(error){
          row.retries++;row.error=error.status?`HTTP ${error.status}: ${error.message}`:'network_or_ack_error';
          if(error.status>=400&&error.status<500&&error.status!==429){row.status='failed';row.next_at=null;}
          else row.next_at=Date.now()+Math.min(300000,2000*2**Math.min(row.retries,7))+Math.floor(Math.random()*1000);
          await put(row);
          if(error.status===401||!navigator.onLine)break;
        }
      }
    }catch{ /* Durable records stay untouched; update() shows local storage errors. */ }
    finally{await update();}
  }
  function flush(){
    if(!flushFlight)flushFlight=exclusive(performFlush).finally(()=>{flushFlight=null;});
    return flushFlight;
  }
  function id(){return crypto.randomUUID();}
  function begin(list,{rev=false,picture=false,exam=false,animal=0,masteryTopic=null}={}){
    const topics=[...new Set(list.map(item=>item.t))];
    return {event_id:id(),attempt_id:id(),xp_epoch:connection?.xp_epoch||null,lesson_id:masteryTopic?'mastery:'+masteryTopic:rev?'review:all':exam?'exam:'+animal:
      picture?'diagram:'+topics[0]:topics.length===1?'quiz:topic-'+topics[0]:'mix:all'};
  }
  async function complete(round){
    const identity=round.familyAttempt;
    if(!identity)throw new Error('missing_attempt_identity');
    // No answer texts are collected. Review correctness is not independent mastery.
    const event={schema_version:2,...identity,child_id:CHILD,app_id:APP,evidence:round.evidence||[],
      material_version:'bio-cat-dog-20261205-v1',event_type:'lesson_completed',
      device_time:round.familyCompletedAt||(round.familyCompletedAt=new Date().toISOString()),
      result:{task_count:round.list.length,independent_correct:round.rev?null:round.right,
        answer_count:round.results.length,hints:0,completed:true,active_seconds:null}};
    const existing=await transaction('events','readonly',s=>s.get(event.event_id));
    if(!existing)await put({event_id:event.event_id,event,status:'pending',retries:0,next_at:0,error:null});
    await update();
    flush();
  }
  async function connectTo(url,code){return exclusive(async()=>{
    const parsed=new URL(url);
    if(parsed.protocol!=='https:'&&!(parsed.protocol==='http:'&&parsed.hostname==='127.0.0.1'))throw new Error('HTTPS erforderlich (lokaler Test: 127.0.0.1).');
    if(parsed.username||parsed.password||parsed.search||parsed.hash)throw new Error('Ungültige Serveradresse.');
    const old=connection;
    connection={url:parsed.href.replace(/\/$/,'')};
    let paired;
    try{paired=await send('v1/pair',{code});}catch(error){connection=old;throw error;}
    if(paired.child_id!==CHILD||paired.app_id!==APP){connection=old;throw new Error('Dieser Pilot ist für Angelina · Biologie. Bitte passenden Code verwenden.');}
    connection={...connection,...paired};
    await setting('connection',connection);
    for(const row of await all())if(row.status!=='synced'){row.status='pending';row.next_at=0;row.error=null;await put(row);}
    await update();
  }).then(flush);}
  async function refreshPolicy(){
    if(!connection||!navigator.onLine)return;
    try{
      const response=await fetch(connection.url+'/v1/device',{headers:{Authorization:'Bearer '+connection.token},cache:'no-store',credentials:'omit'});
      if(response.ok){connection={...connection,...await response.json()};await setting('connection',connection);}
    }catch{}
  }
  async function init(){
    box=document.createElement('section');box.setAttribute('aria-label','Familienprofil und Synchronisierung');
    box.style.cssText='max-width:980px;margin:12px auto;padding:14px;box-sizing:border-box;border:1px solid #aebfb2;border-radius:12px;background:#edf3e8;color:#16383a';
    box.innerHTML='<strong>Familienprofil: Angelina · Biologie</strong><p>Deine abgeschlossenen Übungen werden für deine Eltern gespeichert. Familien-XP: Lektion 3, Klassenarbeit 5, Thema 20 — nur einmal pro Inhalt. Alte Übungen werden nicht nachträglich belohnt.</p><p data-status role="status" aria-live="polite"></p><button type="button" data-retry>Jetzt synchronisieren</button> <details><summary>Verbindung · für Eltern</summary><form><label>Server (HTTPS) <input name="server" type="url" required placeholder="https://…/learning"></label><label> Einmaliger Verbindungscode <input name="code" type="password" autocomplete="off" required></label> <button>Verbinden</button></form><p data-connection-error role="alert"></p><p>Ein Code verbindet nur dieses Profil mit dieser App. Keine Google-Anmeldung nötig. Vor dem Löschen von Browserdaten synchronisieren: eine noch lokale Warteschlange kann sonst verloren gehen.</p><pre data-diagnostics></pre></details>';
    const target=document.querySelector('main')||document.body;target.prepend(box);status=box.querySelector('[data-status]');
    const form=box.querySelector('form');
    try{connection=await setting('connection');if(connection)form.elements.server.value=connection.url;}catch{}
    form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector('button');button.disabled=true;
      try{await connectTo(form.elements.server.value,form.elements.code.value);form.elements.code.value='';box.querySelector('[data-connection-error]').textContent='Profil verbunden.';}
      catch(error){box.querySelector('[data-connection-error]').textContent='Verbindung fehlgeschlagen: '+error.message;}
      finally{button.disabled=false;}};
    box.querySelector('[data-retry]').onclick=async()=>{
      try{await exclusive(async()=>{for(const row of await all())if(row.status!=='synced'){row.status='pending';row.next_at=0;await put(row);}});await flush();}catch{await update();}
    };
    await refreshPolicy();await update();flush();setInterval(flush,15000);
    addEventListener('online',()=>{refreshPolicy();flush();});document.addEventListener('visibilitychange',()=>{if(!document.hidden){refreshPolicy();flush();}});
  }
  async function requireMastery(topic){
    if(!connection||!navigator.onLine)throw new Error('Verbinde dich zuerst und synchronisiere die vier Lektionen dieses Themas.');
    const response=await fetch(connection.url+'/v1/requirements?topic=bio.'+topic,{headers:{Authorization:'Bearer '+connection.token},cache:'no-store',credentials:'omit'});
    if(!response.ok||!(await response.json()).ready)throw new Error('Zuerst alle vier Lektionen abschließen und synchronisieren. Die Verarbeitung kann bis zu einer Minute dauern.');
  }
  window.FamilyLearning={begin,complete,requireMastery};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

/* Durable outbox v1. This file contains no server or Google credentials. */
(() => {
  'use strict';
  const APP='biologie-klasse5', CHILD='angelina', DB='family-learning-biologie-v1';
  const PROGRESS='biologie-klasse5-v2', APPLY='family-learning-transfer-apply', TARGET='https://miklboss.github.io/biologie-angelina/';
  let connection=null, box=null, status=null, serial=Promise.resolve(), flushFlight=null, serverHint=null, syncAgain=false;
  // Transfer between origins (server pilot -> GitHub Pages). Runs synchronously before the lesson
  // script reads localStorage, so the reload's pagehide save cannot overwrite the imported progress.
  function mergeProgress(target,source){
    if(!target||typeof target!=='object')return source;
    const max=(a,b)=>Math.max(Number(a)||0,Number(b)||0), out={...source,...target};
    for(const k of ['points','total','right','seconds'])out[k]=max(target[k],source[k]);
    out.log={...(source.log||{})};for(const [d,n] of Object.entries(target.log||{}))out.log[d]=max(out.log[d],n);
    out.forms={...(source.forms||{})};
    for(const [id,f] of Object.entries(target.forms||{})){const o=out.forms[id];
      out.forms[id]=!o||f.stage>o.stage||(f.stage===o.stage&&(f.due||0)>=(o.due||0))?f:o;}
    out.pet=target.pet||source.pet;return out;
  }
  try{
    const pending=sessionStorage.getItem(APPLY);
    if(pending){
      sessionStorage.removeItem(APPLY);
      const source=JSON.parse(pending), before=localStorage.getItem(PROGRESS);
      if(source&&typeof source==='object'){
        if(before)localStorage.setItem(PROGRESS+'.before-transfer-'+Date.now(),before);
        let target=null;try{target=JSON.parse(before);}catch{}
        localStorage.setItem(PROGRESS,JSON.stringify(mergeProgress(target,source)));
      }
    }
  }catch{ /* Leave existing progress untouched on any storage error. */ }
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
  function flush(again=false){
    if(flushFlight){if(again===true)syncAgain=true;return flushFlight;}
    flushFlight=exclusive(performFlush).finally(()=>{flushFlight=null;if(syncAgain){syncAgain=false;flush();}});
    return flushFlight;
  }
  async function wake(){
    if(!navigator.onLine)return update();
    try{
      await exclusive(async()=>{for(const row of await all())if(row.status==='pending'&&row.next_at>Date.now()){row.next_at=0;await put(row);}});
      flush(true);refreshPolicy();
    }catch{await update();}
  }
  function id(){return crypto.randomUUID();}
  function begin(list,{rev=false,picture=false,exam=false,animal=0,masteryTopic=null}={}){
    const topics=[...new Set(list.map(item=>item.t))];
    return {event_id:id(),attempt_id:id(),xp_epoch:connection?.xp_epoch||serverHint?.xp_epoch||null,lesson_id:masteryTopic?'mastery:'+masteryTopic:rev?'review:all':exam?'exam:'+animal:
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
    flush(true);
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
  const b64=text=>{const bytes=new TextEncoder().encode(text);let s='';for(const x of bytes)s+=String.fromCharCode(x);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
  const unb64=text=>{const s=atob(text.replace(/-/g,'+').replace(/_/g,'/'));return new TextDecoder().decode(Uint8Array.from(s,c=>c.charCodeAt(0)));};
  async function exportPackage(){
    // No device token is exported: the new address is paired again with a fresh one-time code.
    const rows=await all();
    return {kind:'family-learning-transfer',v:1,app_id:APP,child_id:CHILD,transfer_id:id(),created_at:new Date().toISOString(),
      source:location.origin+location.pathname,progress:localStorage.getItem(PROGRESS),
      server:connection?{url:connection.url,xp_epoch:connection.xp_epoch||null}:serverHint,
      events:rows.map(r=>({event_id:r.event_id,event:r.event,status:r.status==='synced'?'synced':'pending',received_at:r.received_at||null}))};
  }
  function checkPackage(p){
    if(!p||p.kind!=='family-learning-transfer'||p.v!==1)throw new Error('Unbekanntes Format.');
    if(p.app_id!==APP||p.child_id!==CHILD)throw new Error('Diese Datei gehört zu einem anderen Profil oder Fach.');
    if(!Array.isArray(p.events)||p.events.length>2000)throw new Error('Ungültige Ergebnisliste.');
    for(const e of p.events)if(!e||!e.event||e.event.event_id!==e.event_id||e.event.child_id!==CHILD||e.event.app_id!==APP)throw new Error('Ungültiges Ergebnis in der Datei.');
    if(p.progress!=null){const v=JSON.parse(p.progress);if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('Ungültiger Fortschritt.');}
    if(p.server&&p.server.url){const u=new URL(p.server.url);if(u.protocol!=='https:'&&!(u.protocol==='http:'&&u.hostname==='127.0.0.1'))throw new Error('Server muss HTTPS sein.');}
    return p;
  }
  async function importPackage(p){
    checkPackage(p);
    let added=0;
    await exclusive(async()=>{
      for(const e of p.events){
        // Never overwrite a local record; identical payloads are deduplicated by the server.
        if(await transaction('events','readonly',s=>s.get(e.event_id)))continue;
        await put({event_id:e.event_id,event:e.event,status:e.status==='synced'?'synced':'pending',received_at:e.received_at||undefined,
          retries:0,next_at:0,error:null,imported_from:p.transfer_id});
        added++;
      }
      if(p.server&&p.server.url&&!connection){serverHint={url:p.server.url,xp_epoch:p.server.xp_epoch||null};await setting('server_hint',serverHint);}
      await setting('last_import',{transfer_id:p.transfer_id,at:new Date().toISOString(),source:p.source,added});
    });
    if(p.progress)sessionStorage.setItem(APPLY,p.progress);
    return added;
  }
  function transferUi(){
    const panel=document.createElement('div');panel.setAttribute('data-transfer-panel','');
    panel.innerHTML='<p><strong>Umzug auf neue Adresse oder Gerät</strong></p><p>Überträgt Punkte, Lernstand und noch nicht gesendete Ergebnisse. Bereits gesendete Ergebnisse werden nicht doppelt gezählt. Der Verbindungsschlüssel wird nicht übertragen – an der neuen Adresse bitte mit neuem Code verbinden.</p>'+
      (location.href.startsWith(TARGET)?'':'<p><a data-move class="primary" href="#">Jetzt zur neuen Adresse umziehen</a></p>')+
      '<p><button type="button" data-save>Sicherung als Datei speichern</button> <label>Datei übernehmen <input type="file" accept="application/json,.json" data-file></label></p><p data-transfer role="status"></p>';
    const out=panel.querySelector('[data-transfer]');
    const move=panel.querySelector('[data-move]');
    if(move)move.onclick=async e=>{e.preventDefault();try{location.href=TARGET+'#transfer='+b64(JSON.stringify(await exportPackage()));}catch(err){out.textContent='Umzug nicht möglich: '+err.message;}};
    panel.querySelector('[data-save]').onclick=async()=>{try{const blob=new Blob([JSON.stringify(await exportPackage())],{type:'application/json'});
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='biologie-angelina-sicherung-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();
      out.textContent='Sicherung gespeichert.';}catch(err){out.textContent='Speichern nicht möglich: '+err.message;}};
    panel.querySelector('[data-file]').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{confirmImport(checkPackage(JSON.parse(await f.text())));}catch(err){out.textContent='Datei nicht übernommen: '+err.message;}};
    return panel;
  }
  function confirmImport(p){
    let progress={};try{progress=JSON.parse(p.progress)||{};}catch{}
    const open=p.events.filter(e=>e.status!=='synced').length;
    const dialog=document.createElement('section');dialog.setAttribute('role','alertdialog');
    dialog.style.cssText='border:2px solid #16383a;border-radius:12px;padding:12px;margin:10px 0;background:#fff';
    dialog.innerHTML='<strong>Fortschritt übernehmen?</strong><p>Punkte: '+(Number(progress.points)||0)+' · Ergebnisse: '+p.events.length+' (davon noch nicht gesendet: '+open+'). Vorhandener Fortschritt auf diesem Gerät bleibt erhalten und wird zusammengeführt; eine Sicherheitskopie wird angelegt.</p><button type="button" class="primary" data-yes>Übernehmen</button> <button type="button" data-no>Abbrechen</button><p data-msg role="status"></p>';
    dialog.querySelector('[data-no]').onclick=()=>{dialog.remove();history.replaceState(null,'',location.pathname+location.search);};
    dialog.querySelector('[data-yes]').onclick=async()=>{const msg=dialog.querySelector('[data-msg]');
      dialog.querySelectorAll('button').forEach(b=>b.disabled=true);
      try{const added=await importPackage(p);msg.textContent='Übernommen: '+added+' Ergebnisse. Seite wird neu geladen …';
        history.replaceState(null,'',location.pathname+location.search);setTimeout(()=>location.reload(),600);}
      catch(err){msg.textContent='Übernahme unterbrochen: '+err.message+'. Bereits übernommene Ergebnisse bleiben gespeichert; erneut versuchen ist sicher.';dialog.querySelectorAll('button').forEach(b=>b.disabled=false);}};
    box.prepend(dialog);
  }
  async function init(){
    const shell=document.createElement('aside');shell.className='family-learning-profile';shell.style.cssText='max-width:980px;margin:8px auto;color:#41515d;font:16px/1.5 system-ui';
    const disclosure=document.createElement('details');disclosure.innerHTML='<summary style="cursor:pointer;padding:6px 10px">Familienprofil</summary>';
    box=document.createElement('div');box.setAttribute('aria-label','Familienprofil und Synchronisierung');
    box.style.cssText='padding:14px;box-sizing:border-box;border:1px solid #d5dce1;border-radius:10px;background:#fff;color:#263842';
    box.innerHTML='<strong>Familienprofil: Angelina · Biologie</strong><p>Deine abgeschlossenen Übungen werden für deine Eltern gespeichert. Familien-XP: Lektion 3, Klassenarbeit 5, Thema 20 — nur einmal pro Inhalt. Alte Übungen werden nicht nachträglich belohnt.</p><p data-auto>Automatische Synchronisierung: Ergebnisse werden nach jeder abgeschlossenen Lektion selbstständig gesendet. Offline bleiben sie gespeichert und werden beim nächsten Öffnen mit Internet übertragen. Du musst nichts drücken.</p><p data-status role="status" aria-live="polite"></p><details><summary>Verbindung · für Eltern</summary><form><label>Server (HTTPS) <input name="server" type="url" required placeholder="https://…/learning"></label><label> Einmaliger Verbindungscode <input name="code" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" required></label> <button>Verbinden</button></form><p data-connection-error role="alert"></p><p>Ein Code verbindet nur dieses Profil mit dieser App. Keine Google-Anmeldung nötig. Vor dem Löschen von Browserdaten die automatische Übertragung abwarten.</p><button type="button" data-retry>Übertragung erneut versuchen · für Eltern</button><pre data-diagnostics></pre></details>';
    const target=document.querySelector('main')||document.body;disclosure.append(box);shell.append(disclosure);target.prepend(shell);status=box.querySelector('[data-status]');
    const form=box.querySelector('form');
    box.querySelector('details').append(transferUi());
    try{connection=await setting('connection');serverHint=await setting('server_hint')||null;
      if(connection)form.elements.server.value=connection.url;else if(serverHint)form.elements.server.value=serverHint.url;}catch{}
    if(location.hash.startsWith('#transfer=')){
      try{confirmImport(checkPackage(JSON.parse(unb64(location.hash.slice(10)))));}
      catch(err){box.querySelector('[data-connection-error]').textContent='Umzugsdaten nicht lesbar: '+err.message;}
    }
    form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector('button');button.disabled=true;
      try{await connectTo(form.elements.server.value,form.elements.code.value);form.elements.code.value='';box.querySelector('[data-connection-error]').textContent='Profil verbunden.';}
      catch(error){box.querySelector('[data-connection-error]').textContent='Verbindung fehlgeschlagen: '+error.message;}
      finally{button.disabled=false;}};
    box.querySelector('[data-retry]').onclick=async()=>{
      try{await exclusive(async()=>{for(const row of await all())if(row.status!=='synced'){row.status='pending';row.next_at=0;await put(row);}});await flush();}catch{await update();}
    };
    await refreshPolicy();await update();wake();setInterval(flush,15000);
    addEventListener('online',wake);addEventListener('pageshow',wake);addEventListener('focus',wake);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake();});
  }
  async function requireMastery(topic){
    if(!connection||!navigator.onLine)throw new Error('Verbinde dich zuerst und synchronisiere die vier Lektionen dieses Themas.');
    const response=await fetch(connection.url+'/v1/requirements?topic=bio.'+topic,{headers:{Authorization:'Bearer '+connection.token},cache:'no-store',credentials:'omit'});
    if(!response.ok||!(await response.json()).ready)throw new Error('Zuerst alle vier Lektionen abschließen und synchronisieren. Die Verarbeitung kann bis zu einer Minute dauern.');
  }
  window.FamilyLearning={begin,complete,requireMastery,transfer:{exportPackage,encode:p=>b64(JSON.stringify(p))}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

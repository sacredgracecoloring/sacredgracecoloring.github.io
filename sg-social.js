/* Sacred Grace community interactions. No secret keys or external trackers. */
(()=>{'use strict';
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,fn)=>{const b=el('button',text,'sg-social-button');b.type='button';b.addEventListener('click',fn);return b;};
 const base=()=>new URL('./',location.href);
 const url=(kind,id)=>new URL((kind==='post'?'discussion.html':'artwork-detail.html')+'?id='+encodeURIComponent(String(id)),base()).href;
 function pageUrl(file='index.html'){return new URL(file,base()).href;}
 async function share(href,title){
  if(navigator.share){try{await navigator.share({title,url:href});return;}catch(e){if(e.name==='AbortError')return;}}
  try{await navigator.clipboard.writeText(href);window.alert('Link copied. You can paste it anywhere.');}catch{window.prompt('Copy this link to share:',href);}
 }
 function link(text,href,cls){const a=el('a',text,cls);a.href=href;return a;}
 function shareButton(href,title,label='↗ Share'){return button(label,()=>share(href,title));}
 const names={like:'👍 Like',love:'❤️ Love',amen:'🙏 Amen'};
 // Render a reaction row. The database returns only totals and the viewer's own choice.
 function reactions(client,kind,id,canInteract,onCount){const wrap=el('div',undefined,'sg-social-actions'),note=el('small','','sg-social-note');let busy=false,stats=null;
  const controls=Object.entries(names).map(([key,label])=>{const b=button(label,async()=>{if(!canInteract){location.href=pageUrl('profile.html');return;}if(busy||!stats)return;busy=true;controls.forEach(x=>x.b.disabled=true);note.textContent='Saving…';try{const r=await client.rpc('sg_social_react',{p_kind:kind,p_id:String(id),p_reaction:stats.mine===key?null:key});if(r.error)throw r.error;await refresh();}catch(e){note.textContent=e.message||'Could not save reaction.';}finally{busy=false;controls.forEach(x=>x.b.disabled=!stats);}});b.disabled=true;b.setAttribute('aria-pressed','false');wrap.append(b);return {key,label,b};});
  wrap.append(note);
  async function refresh(){try{const r=await client.rpc('sg_social_stats',{p_kind:kind,p_id:String(id)});if(r.error)throw r.error;stats=r.data;for(const x of controls){x.b.textContent=x.label+' '+Number(stats[x.key]||0);x.b.setAttribute('aria-pressed',String(stats.mine===x.key));x.b.disabled=busy;}note.textContent='';if(onCount)onCount(Number(stats.comments||0));}catch(e){stats=null;controls.forEach(x=>x.b.disabled=true);note.textContent='Reactions unavailable. Refresh to retry.';}}
  refresh();return {node:wrap,refresh};
 }
 function cardActions(client,kind,row,canInteract){const wrap=el('div',undefined,'sg-social-card-actions');const open=link('View '+(kind==='post'?'discussion':'artwork'),url(kind,row.id),'sg-social-link');wrap.append(open);if(row.is_approved){const comments=link('💬 Comments',url(kind,row.id)+'#comments','sg-social-link');const r=reactions(client,kind,row.id,canInteract,n=>comments.textContent='💬 Comments '+n);wrap.append(comments,shareButton(url(kind,row.id),row.title),r.node);}return wrap;}
 function reportForm(client,kind,id,canInteract){const wrap=el('div',undefined,'sg-report-wrap');const open=button('⚑ Report',()=>{if(!canInteract){location.href=pageUrl('profile.html');return;}form.hidden=!form.hidden;if(!form.hidden)select.focus();});const form=el('form',undefined,'sg-report-form');form.hidden=true;const label=el('label','Reason for reporting'),select=el('select');for(const name of ['Spam','Harassment','Inappropriate content','Copyright','Other']){const o=el('option',name);o.value=name;select.append(o);}label.append(select);const detailLabel=el('label','Additional details (optional)'),detail=el('textarea');detail.maxLength=500;detail.rows=2;detailLabel.append(detail);const submit=el('button','Send private report','sg-social-button');submit.type='submit';const cancel=button('Cancel',()=>{form.hidden=true;});const note=el('p','','sg-social-note');note.setAttribute('role','status');form.append(label,detailLabel,submit,cancel,note);form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;cancel.disabled=true;try{const r=await client.rpc('sg_social_report',{p_kind:kind,p_id:String(id),p_reason:select.value,p_detail:detail.value.trim()});if(r.error)throw r.error;form.hidden=true;open.textContent='✓ Report sent';open.disabled=true;const n=el('small','Thank you. Your report is private and will be reviewed.','sg-social-note');wrap.append(n);}catch(e){note.textContent=e.message||'Could not send report.';}finally{submit.disabled=false;cancel.disabled=false;}};wrap.append(open,form);return wrap;}
 window.SGSocial={el,button,link,url,pageUrl,share,shareButton,reactions,cardActions,reportForm};
 // Share only safe public URLs: never a session callback or a private profile/admin URL.
 function installShare(){const foot=document.querySelector('.sg-footer');if(!foot)return;const path=location.pathname.split('/').pop();let file=['community.html','artwork.html'].includes(path)?path:'index.html';if(['discussion.html','artwork-detail.html'].includes(path))return;foot.append(document.createTextNode(' · '),shareButton(pageUrl(file),'Sacred Grace Bible Coloring Club',file==='index.html'?'↗ Share Sacred Grace':'↗ Share this page'));}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installShare);else installShare();
})();

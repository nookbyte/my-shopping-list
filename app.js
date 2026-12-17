'use strict';
const C=Shopping,$=id=>document.getElementById(id),KEY='my-shopping-list-v1';
let state=C.blank(),tab='Grocery',editing=null,quickProductId=null,timer,storageOK=true,damaged=false;
try{const saved=localStorage.getItem(KEY);if(saved)state=C.validate(JSON.parse(saved));}catch(e){damaged=true;storageOK=false;$('save-status').textContent='Saved data could not be read. Download a recovery copy before restoring.';}
function notify(message){$('toast').textContent=message;clearTimeout(timer);timer=setTimeout(()=>$('toast').textContent='',4500);}
function persist(){if(damaged){$('save-status').textContent='Recovery needed: changes are not saved. Export a backup.';return;}try{localStorage.setItem(KEY,JSON.stringify(state));storageOK=true;$('save-status').textContent='Saved on this device';window.dispatchEvent(new Event('shopping-local-save'));}catch(e){storageOK=false;$('save-status').textContent='Storage unavailable — download a backup before closing.';}}
function theme(){if(state.theme==='system')delete document.documentElement.dataset.theme;else document.documentElement.dataset.theme=state.theme;$('theme').value=state.theme;}
const money=n=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(n);
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function cats(){return [...new Set(state.products.filter(p=>p.tab===tab).map(p=>p.category))].sort();}
function render(){
 const productScroll=$('products').scrollTop,orderScroll=$('order').scrollTop;
 theme();document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
 $('budget-label').textContent=tab+' budget · optional';$('budget').value=state.budgets[tab]??'';
 const category=$('category').value;$('category').replaceChildren(new Option('All categories',''),...cats().map(c=>new Option(c,c)));$('category').value=cats().includes(category)?category:'';
 $('categories').replaceChildren(...cats().map(c=>new Option(c,c)));
 const products=state.products.filter(p=>p.tab===tab),selected=products.filter(p=>p.selected),sum=C.totals(products);
 $('total-label').textContent=sum.missing?'PRICED ITEMS · PARTIAL TOTAL':'ESTIMATED TOTAL';$('total').textContent=money(sum.total);$('missing').textContent=sum.missing?sum.missing+' selected item(s) without prices; excluded from total.':sum.count+' selected item(s) · all selected prices included';
 const budget=state.budgets[tab],remaining=budget===null?null:budget-sum.total;$('remaining').textContent=remaining===null?'Set a budget for this tab.':(remaining<0?'Over budget by '+money(-remaining):money(remaining)+' remaining')+(sum.missing?' · provisional':'');$('remaining').className=remaining!==null&&remaining<0?'over':'muted';
 const query=$('search').value.toLocaleLowerCase().trim();const visible=products.filter(p=>(!$('category').value||p.category===$('category').value)&&(!$('selected-only').checked||p.selected)&&[p.name,p.category,p.notes].join(' ').toLocaleLowerCase().includes(query)).sort((a,b)=>a.category.localeCompare(b.category)||a.name.localeCompare(b.name));
 $('count').textContent=visible.length+' / '+products.length;$('products').replaceChildren();
 if(!products.length){const box=el('div',undefined,'empty');box.append(el('h3','Make this list yours'),el('p','Import your private seed JSON below, or add your first product.'));$('products').append(box);}else if(!visible.length)$('products').append(el('p','No matching products. Try another search or filter.','empty'));
 let group=null,prev=null;
 for(const p of visible){if(p.category!==prev){group=el('div',undefined,'group');group.append(el('h3',p.category));$('products').append(group);prev=p.category;}const row=el('div',undefined,'product'+(p.selected?' chosen':''));const check=el('input');check.type='checkbox';check.checked=p.selected;check.setAttribute('aria-label','Select '+p.name);check.dataset.selectId=p.id;check.onchange=()=>{
 if(check.checked){check.checked=false;openQuickQuantity(p);return;}
 p.selected=false;p.inBasket=false;persist();render();
 };const label=el('div');label.append(el('span',p.name,'product-name'),el('small',p.qty+' '+p.unit+' · '+(p.price===null?'No price':money(p.price)+' / '+p.unit)));if(p.notes)label.append(el('small',p.notes));const edit=el('button','Edit','edit');edit.setAttribute('aria-label','Edit '+p.name);edit.onclick=()=>openEditor(p);row.append(check,label,edit);group.append(row);}
 renderOrder(selected,sum);

 $('products').scrollTop=productScroll;$('order').scrollTop=orderScroll;
}
function renderOrder(selected=state.products.filter(p=>p.tab===tab&&p.selected),sum=C.totals(selected)){
 const order=$('order'),scroll=order.scrollTop,progress=C.basketProgress(selected);
 $('order-count').textContent=progress.total+' '+(progress.total===1?'item':'items');
 $('basket-count').textContent=progress.collected+' of '+progress.total+' in basket';
 $('basket-remaining').textContent=progress.remaining+' left';$('basket-progress').max=progress.total||1;$('basket-progress').value=progress.collected;
 $('clear-basket').disabled=progress.collected===0;$('hide-collected').disabled=progress.total===0;
 order.replaceChildren();
 const visible=selected.filter(p=>!$('hide-collected').checked||!p.inBasket).sort((a,b)=>a.category.localeCompare(b.category)||a.name.localeCompare(b.name));
 for(const p of visible){const row=el('div',undefined,'order-row'+(p.inBasket?' in-basket':''));const label=el('label',undefined,'basket-item');const check=el('input');check.type='checkbox';check.checked=p.inBasket;check.dataset.basketId=p.id;check.setAttribute('aria-label','In basket: '+p.name);const details=el('span');details.append(el('strong',p.name),el('small',p.qty+' '+p.unit+(p.notes?' · '+p.notes:'')));label.append(check,details);const meta=el('div',undefined,'order-meta');
 const qtyButton=el('button','Qty','order-qty');qtyButton.type='button';qtyButton.dataset.qtyId=p.id;qtyButton.setAttribute('aria-label','Change quantity: '+p.name);qtyButton.onclick=()=>openQuickQuantity(p);
 meta.append(el('span',p.price===null?'Unpriced':money(C.totals([p]).total)),qtyButton);row.append(label,meta);order.append(row);
 check.onchange=()=>{p.inBasket=check.checked;persist();renderOrder();const next=[...order.querySelectorAll('input[data-basket-id]')].find(c=>c.dataset.basketId===p.id)||order.querySelector('input[data-basket-id]')||$('hide-collected');next.focus({preventScroll:true});};}
 if(!progress.total)order.append(el('p','Tick products to build your order.','muted'));else if(!visible.length)order.append(el('p','Everything is in your basket! Uncheck “Hide items in basket” to review.','muted'));
 if(progress.total)order.append(el('p',(sum.missing?'Partial total: ':'Estimated total: ')+money(sum.total)));
 order.scrollTop=scroll;
}
$('hide-collected').onchange=()=>renderOrder();
$('clear-basket').onclick=()=>{if(confirm('Clear all basket marks in '+tab+'? Your selected products, quantities and saved lists stay unchanged.')){state.products=C.clearBasket(state.products,tab);persist();renderOrder();}};
function openQuickQuantity(product){
 quickProductId=product.id;
 $('quick-qty-product').textContent=product.name;
 $('quick-qty-unit').textContent='('+product.unit+')';
 $('quick-qty-value').value=product.qty;
 $('quick-qty-submit').textContent=product.selected?'Save quantity':'Add to list';
 $('quick-qty-error').textContent='';
 $('quick-qty').showModal();
 $('quick-qty-submit').focus();
}
function saveQuickQuantity(raw){
 try{
  const product=state.products.find(p=>p.id===quickProductId&&p.tab===tab);
  if(!product)throw Error('Product no longer exists. Close and try again.');
  const updated=C.setTripQuantity(product,raw);
  Object.assign(product,updated);
  persist();
  $('quick-qty').close();
  render();
  const target=[...document.querySelectorAll('[data-select-id],[data-qty-id]')].find(e=>(e.dataset.selectId===product.id||e.dataset.qtyId===product.id)&&e.getClientRects().length);
  target?.focus({preventScroll:true});
 }catch(e){$('quick-qty-error').textContent=e.message;}
}
$('quick-qty-form').onsubmit=e=>{e.preventDefault();saveQuickQuantity($('quick-qty-value').value);};
$('quick-qty-presets').onclick=e=>{const button=e.target.closest('button[data-qty]');if(button)saveQuickQuantity(button.dataset.qty);};
$('quick-qty-cancel').onclick=()=>$('quick-qty').close();
$('quick-qty').addEventListener('close',()=>{quickProductId=null;});
function openEditor(p){editing=p?.id??null;$('product-form').reset();$('editor-title').textContent=p?'Edit product':'Add product';$('name').value=p?.name??'';$('edit-category').value=p?.category??'Other';$('qty').value=p?.qty??'1';$('unit').value=p?.unit??'piece';$('price').value=p?.price??'';$('notes').value=p?.notes??'';$('starting').checked=!p;$('delete').hidden=!p;$('form-error').textContent='';$('editor').showModal();$('name').focus();}
$('product-form').onsubmit=e=>{e.preventDefault();try{C.quantity($('qty').value);const old=state.products.find(p=>p.id===editing);const p={id:editing??crypto.randomUUID(),tab,name:$('name').value.trim(),category:$('edit-category').value.trim(),qty:$('qty').value.trim(),defaultQty:(!old||$('starting').checked)?$('qty').value.trim():old.defaultQty,unit:$('unit').value.trim(),price:C.price($('price').value),notes:$('notes').value.trim(),selected:old?.selected??false,inBasket:!!old?.inBasket&&C.quantity(old.qty)===C.quantity($('qty').value)&&old.unit===$('unit').value.trim()};const next={...state,products:[...state.products.filter(x=>x.id!==editing),p]};state=C.validate(next);persist();$('editor').close();render();}catch(e){$('form-error').textContent=e.message;}};
$('delete').onclick=()=>{if(confirm('Delete this product from your catalog?')){state.products=state.products.filter(p=>p.id!==editing);persist();$('editor').close();render();}};
$('cancel').onclick=()=>$('editor').close();$('add').onclick=()=>openEditor();
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{tab=b.dataset.tab;$('category').value='';$('search').value='';render();$('products').scrollTop=0;};
$('search').oninput=render;$('category').onchange=render;$('selected-only').onchange=render;
$('theme').onchange=()=>{state.theme=$('theme').value;persist();theme();};
$('budget').onchange=()=>{try{state.budgets[tab]=C.price($('budget').value);$('budget').setCustomValidity('');persist();render();}catch(e){$('budget').setCustomValidity(e.message);$('budget').reportValidity();}};$('budget').oninput=()=>$('budget').setCustomValidity('');
$('reset').onclick=()=>{if(confirm('Reset '+tab+' selections, basket marks and quantities? Saved prices, budget and products will remain.')){state.products=C.reset(state.products,tab);persist();render();}};
function listText(){const ps=state.products.filter(p=>p.tab===tab&&p.selected),s=C.totals(ps);if($('copy-format').value==='simple')return C.simpleOrder(ps);return tab+' shopping list\n\n'+ps.map(p=>p.qty+' '+p.unit+' × '+p.name+(p.notes?' ('+p.notes+')':'')+(p.price===null?' — price unknown':' — '+money(C.totals([p]).total))).join('\n')+'\n\n'+(s.missing?'Partial total':'Estimated total')+': '+money(s.total)+(s.missing?'\n'+s.missing+' item(s) without prices; excluded.':'')+(state.budgets[tab]===null?'':'\nBudget: '+money(state.budgets[tab]));}
$('copy').onclick=async()=>{if(!state.products.some(p=>p.tab===tab&&p.selected)){notify('Select a product first.');return;}const text=listText();try{await navigator.clipboard.writeText(text);notify('Shopping list copied.');}catch(e){$('copy-text').value=text;$('copy-dialog').showModal();$('copy-text').select();}};$('close-copy').onclick=()=>$('copy-dialog').close();
function download(content,name){const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));const a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}
$('backup').onclick=()=>{if(damaged){try{download(localStorage.getItem(KEY)??'{}','shopping-recovery-private.json');}catch(e){notify('Cannot read the stored recovery data.');}return;}download(JSON.stringify(state,null,2),'shopping-backup-private-'+new Date().toISOString().slice(0,10)+'.json');};
$('restore').onclick=()=>$('file').click();$('file').onchange=async()=>{const file=$('file').files[0];if(!file)return;try{if(file.size>5000000)throw Error('Choose a JSON file smaller than 5 MB.');const restored=C.validate(JSON.parse(await file.text()));if(confirm('Replace both catalogs, selections, basket marks, prices, budgets, saved lists and appearance with this file ('+restored.products.length+' products)? Download a backup first if needed.')){state=restored;damaged=false;persist();render();notify(storageOK?'Import complete. Saved on this device.':'Imported in memory. Download a backup; storage is unavailable.');}}catch(e){notify('Import failed: '+e.message);}finally{$('file').value='';}};
function localDate(){const now=new Date();return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');}
$('list-date').value=localDate();
$('toggle-products').onclick=()=>{const hide=!$('catalog-panel').hidden;$('catalog-panel').hidden=hide;$('toggle-products').textContent=hide?'Show all products':'Hide products';$('toggle-products').setAttribute('aria-expanded',String(!hide));document.querySelector('main').classList.toggle('catalog-hidden',hide);if(!hide){$('selected-only').checked=false;$('category').value='';$('search').value='';render();}};
$('save-list').onclick=()=>{try{state=C.saveList(state,tab,$('list-date').value,$('list-title').value,crypto.randomUUID());persist();notify(storageOK&&!damaged?'Saved list for '+$('list-date').value+'.':'List is in memory only. Download a backup before closing.');}catch(e){notify(e.message);}};
function previewSaved(){const list=state.savedLists.find(s=>s.id===$('saved-choice').value);$('saved-preview').textContent=list?C.simpleOrder(list.products):'No saved lists in this tab yet.';$('saved-summary').textContent=list?list.products.length+' products · '+C.basketProgress(list.products).collected+' in basket · '+(C.totals(list.products).missing?'Partial total: ':'Estimated total: ')+money(C.totals(list.products).total)+(list.budget===null?'':' · Budget: '+money(list.budget)):'';$('load-saved').disabled=!list;$('delete-saved').disabled=!list;}
function refreshHistory(){const prior=$('saved-choice').value;const lists=state.savedLists.filter(s=>s.tab===tab).slice().sort((a,b)=>b.date.localeCompare(a.date));$('saved-choice').replaceChildren(...lists.map(s=>new Option(s.date+' · '+s.title,s.id)));if(lists.some(s=>s.id===prior))$('saved-choice').value=prior;previewSaved();}
$('history').onclick=()=>{refreshHistory();$('history-dialog').showModal();};$('saved-choice').onchange=previewSaved;$('close-history').onclick=()=>$('history-dialog').close();
$('load-saved').onclick=()=>{if(!confirm('Load this saved list? This replaces '+tab+' selections, basket marks and budget, and restores its saved product details. Save your current list first if you want to keep it.'))return;try{const saved=state.savedLists.find(s=>s.id===$('saved-choice').value);state=C.loadList(state,saved.id);$('list-date').value=saved.date;$('list-title').value=saved.title;persist();$('history-dialog').close();render();notify('Saved list loaded.');}catch(e){notify(e.message);}};
$('delete-saved').onclick=()=>{if(confirm('Delete this saved snapshot? Your current shopping list stays unchanged.')){state.savedLists=state.savedLists.filter(s=>s.id!==$('saved-choice').value);persist();refreshHistory();}};
window.addEventListener('storage',e=>{if(e.key===KEY)notify('List changed in another window. Reload before editing to use its latest changes.');});
render();
if('serviceWorker' in navigator){navigator.serviceWorker.register('./sw.js').then(async reg=>{await navigator.serviceWorker.ready;const ready=()=>{$('offline-status').textContent='Ready offline';};if(navigator.serviceWorker.controller)ready();else navigator.serviceWorker.addEventListener('controllerchange',ready,{once:true});reg.addEventListener('updatefound',()=>{const worker=reg.installing;worker?.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)notify('App update ready. Close all app windows and reopen to update.');});});}).catch(()=>$('offline-status').textContent='Offline setup failed — reconnect and reload.');}else $('offline-status').textContent='Offline access requires a supported browser and HTTPS.';

function appSnapshot(){return JSON.stringify(state);}
function appCanSync(){return storageOK&&!damaged;}
function applyCloudSnapshot(raw){
 const updated=C.validate(JSON.parse(raw));
 localStorage.setItem(KEY,JSON.stringify(updated));
 state=updated;
 render();
}
$('sync-link').onclick=()=>{$('sync-panel').open=true;};

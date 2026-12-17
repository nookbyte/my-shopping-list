(function(root){
'use strict';
const tabs=['Grocery','Palengke'];
function quantity(raw){
 const s=String(raw).trim().replace(/¼/g,' 1/4').replace(/½/g,' 1/2').replace(/¾/g,' 3/4').trim();
 let n;
 if(/^\d+\s+\d+\/\d+$/.test(s)){const [w,f]=s.split(/\s+/);const [a,b]=f.split('/').map(Number);n=Number(w)+a/b;}
 else if(/^\d+\/\d+$/.test(s)){const [a,b]=s.split('/').map(Number);n=a/b;}
 else if(/^(\d+(\.\d*)?|\.\d+)$/.test(s))n=Number(s);
 if(!Number.isFinite(n)||n<=0||n>1000000)throw Error('Enter a quantity above 0, such as 1, 0.25, 1/4 or 1 1/2.');return n;
}
function price(raw){if(raw===null||String(raw).trim()==='')return null; if(!/^\d+(\.\d{1,2})?$/.test(String(raw)))throw Error('Enter a non-negative amount with up to two decimal places.');const n=Number(raw);if(!Number.isFinite(n)||n>100000000)throw Error('Amount is too large.');return n;}
const blank=()=>({schemaVersion:3,savedLists:[],theme:'system',budgets:{Grocery:null,Palengke:null},products:[]});
function validate(data){
 if(!data||![1,2,3].includes(data.schemaVersion)||!Array.isArray(data.products)||data.products.length>5000)throw Error('Unsupported backup. Expected a supported shopping backup and up to 5,000 products.');
 const out=blank();out.theme=['system','light','dark'].includes(data.theme)?data.theme:'system';
 for(const t of tabs)out.budgets[t]=price(data.budgets?.[t]??null);
 const ids=new Set(); const str=(v,label,max)=>{if(typeof v!=='string'||!v.trim()||v.length>max)throw Error('Invalid '+label);return v.trim();};
 out.products=data.products.map(p=>{const id=str(p.id,'product ID',100);if(ids.has(id))throw Error('Duplicate product ID');ids.add(id);if(!tabs.includes(p.tab))throw Error('Invalid tab');quantity(p.qty);quantity(p.defaultQty??p.qty);return {id,tab:p.tab,name:str(p.name,'product name',120),category:str(p.category,'category',80),qty:String(p.qty),defaultQty:String(p.defaultQty??p.qty),unit:str(p.unit,'unit',30),price:price(p.price??null),selected:p.selected===true,inBasket:p.selected===true&&p.inBasket===true,notes:typeof p.notes==='string'?p.notes.slice(0,300):''};});
 if(data.savedLists!==undefined&&!Array.isArray(data.savedLists))throw Error('Invalid saved lists');
 const savedIds=new Set();let savedCount=0;
 if((data.savedLists??[]).length>500)throw Error('Maximum 500 saved lists per backup.');
 out.savedLists=(data.savedLists??[]).map(list=>{
  const id=str(list.id,'saved list ID',100);if(savedIds.has(id))throw Error('Duplicate saved list ID');savedIds.add(id);
  if(!tabs.includes(list.tab)||!validDate(list.date))throw Error('Invalid saved list date or tab');
  const products=validate({schemaVersion:3,products:list.products}).products;
  savedCount+=products.length;if(savedCount>20000)throw Error('Saved lists are too large.');
  if(!products.length||products.some(p=>p.tab!==list.tab||!p.selected))throw Error('Invalid saved list products');
  return {id,tab:list.tab,date:list.date,title:str(list.title,'saved list title',120),budget:price(list.budget??null),products};
 });return out;
}
function validDate(date){if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;const d=new Date(date+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===date;}
function saveList(state,tab,date,title,id){
 if(!tabs.includes(tab)||!validDate(date))throw Error('Choose a valid date.');
 const products=state.products.filter(p=>p.tab===tab&&p.selected).map(p=>({...p}));
 if(!products.length)throw Error('Select at least one product first.');
 return validate({...state,savedLists:[...(state.savedLists??[]),{id,tab,date,title:title.trim()||tab+' shopping',budget:state.budgets[tab],products}]});
}
function loadList(state,id){
 const list=state.savedLists.find(s=>s.id===id);if(!list)throw Error('Saved list not found.');
 const products=state.products.map(p=>p.tab===list.tab?{...p,selected:false,inBasket:false}:{...p});
 for(const saved of list.products){const i=products.findIndex(p=>p.id===saved.id);if(i>=0){if(products[i].tab!==list.tab)throw Error('Product ID conflict. Restore from a matching backup.');products[i]={...saved};}else products.push({...saved});}
 return validate({...state,products,budgets:{...state.budgets,[list.tab]:list.budget}});
}
function totals(products){let cents=0,missing=0,count=0;for(const p of products.filter(p=>p.selected)){count++;if(p.price===null)missing++;else cents+=Math.round(quantity(p.qty)*Math.round(p.price*100));}return {total:cents/100,missing,count};}
function reset(products,tab){return products.map(p=>p.tab===tab?{...p,selected:false,inBasket:false,qty:p.defaultQty}:p);}
function setTripQuantity(product, raw){
 const qty=String(raw).trim();
 const amount=quantity(qty);
 return {...product,qty,selected:true,inBasket:product.selected===true&&product.inBasket===true&&quantity(product.qty)===amount};
}
function basketProgress(products){const selected=products.filter(p=>p.selected);const collected=selected.filter(p=>p.inBasket).length;return {collected,total:selected.length,remaining:selected.length-collected};}
function clearBasket(products,tab){return products.map(p=>p.tab===tab?{...p,inBasket:false}:p);}
function simpleOrder(products){
 return products.filter(p=>p.selected).map(p=>{
  const unit=p.unit.trim(),key=unit.toLocaleLowerCase();
  const name=p.name.trim();
  let item;
  if(['piece','pieces','pc','pcs','piraso'].includes(key))item=name;
  else if(key==='tali')item=/^tali\s+ng\s+/i.test(name)?name:'Tali ng '+name;
  else return p.qty+' '+unit+' x '+name+(p.notes?' ('+p.notes+')':'');
  return p.qty+' x '+item+(p.notes?' ('+p.notes+')':'');
 }).join('\n');
}
const api={tabs,quantity,price,blank,validate,totals,reset,simpleOrder,saveList,loadList,validDate,basketProgress,clearBasket,setTripQuantity};root.Shopping=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);

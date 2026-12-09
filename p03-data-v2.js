/* P03 – gegevenskern v2, onafhankelijk van de gebruikersinterface. */
(function(root){'use strict';
const KEY='p03-data-v2', OLD=['vehicles','fuel','odometer','charges'], NEW=['maintenance','expenses','recurringCosts','notes','acquisitionCosts','homeTariffs'];
const clone=x=>JSON.parse(JSON.stringify(x));
const fail=m=>{throw new Error(m)};
const nn=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const km=x=>Number.isSafeInteger(x)&&x>=0;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const optional=(x,f)=>x==null||x===''||f(x);
const sort=a=>[...a].sort((x,y)=>x.date.localeCompare(y.date)||x.km-y.km||x.id.localeCompare(y.id));
function validate(x,v2=false){
 if(!x||typeof x!=='object'||(v2&&x.schemaVersion!==2)||!(v2?[...OLD,...NEW]:OLD).every(k=>Array.isArray(x[k])))fail('Ontbrekende gegevensverzameling');
 const ids=new Map();
 for(const k of v2?[...OLD,...NEW]:OLD){const seen=new Set();for(const r of x[k]){
 if(!r||typeof r.id!=='string'||!r.id||seen.has(r.id))fail('Ongeldig of dubbel ID: '+k);seen.add(r.id);
 if(k==='vehicles'){if(typeof r.name!=='string'||!['benzine','diesel','ev'].includes(r.type)||!km(r.km)||!optional(r.purchaseDate,day)||!optional(r.saleDate,day)||(r.purchaseDate&&r.saleDate&&r.saleDate<r.purchaseDate))fail('Ongeldig voertuig');ids.set(r.id,r);if(v2&&(!['active','sold','traded','inactive'].includes(r.status)||!['purchaseAmount','expectedResidual','saleAmount'].every(p=>optional(r[p],nn))||!['purchaseKm','saleKm'].every(p=>optional(r[p],km))||!optional(r.expectedYears,n=>nn(n)&&n>0)))fail('Ongeldige aanschafgegevens');continue;}
 const v=ids.get(r.vehicleId);if(!v)fail('Onbekend voertuig: '+k);
 if(OLD.includes(k)&&!day(r.date))fail('Ongeldige datum: '+k);
 if(k==='fuel'&&!(v.type!=='ev'&&km(r.km)&&nn(r.liters)&&r.liters>0&&nn(r.price)&&nn(r.amount)&&typeof r.full==='boolean'))fail('Ongeldige tankbeurt');
 if(k==='odometer'&&!(v.type==='ev'&&km(r.km)&&nn(r.avg)&&(r.homeRate===undefined||nn(r.homeRate))&&optional(r.legacySameDayRate,nn)))fail('Ongeldige kilometerregistratie');
 if(k==='charges'&&!(v.type==='ev'&&nn(r.kwh)&&r.kwh>0&&nn(r.amount)))fail('Ongeldige laadsessie');
 if(k==='homeTariffs'&&!(v.type==='ev'&&day(r.effectiveDate)&&nn(r.rate)))fail('Ongeldig thuislaadtarief');
 if(['maintenance','expenses','notes','acquisitionCosts'].includes(k)&&(!optional(r.date,day)||!optional(r.km,km)||typeof r.description!=='string'||!r.description.trim()||(k==='maintenance'&&!day(r.date))||(['expenses','acquisitionCosts'].includes(k)&&!nn(r.amount))||(k==='maintenance'&&!optional(r.amount,nn))))fail('Ongeldige registratie: '+k);
 if(k==='recurringCosts'&&!(day(r.startDate)&&optional(r.endDate,day)&&(!r.endDate||r.endDate>=r.startDate)&&nn(r.amount)&&['monthly','quarterly','yearly'].includes(r.frequency)))fail('Ongeldige vaste kosten');
 }}
 if(v2){
 for(const v of x.vehicles){const extra=x.acquisitionCosts.filter(r=>r.vehicleId===v.id).reduce((a,r)=>a+r.amount,0);if(v.purchaseAmount!=null&&v.expectedResidual!=null&&v.expectedResidual>v.purchaseAmount+extra)fail('Restwaarde hoger dan investering');if(v.purchaseKm!=null&&v.saleKm!=null&&v.saleKm<v.purchaseKm)fail('Verkoopkilometerstand lager dan aanschafstand');if(v.status==='active'&&v.saleDate)fail('Actief voertuig heeft een verkoopdatum');}
 for(const r of x.recurringCosts){if(!['Verzekering','Wegenbelasting'].includes(r.category))fail('Kies verzekering of wegenbelasting');const same=t=>t.vehicleId===r.vehicleId&&t.category===r.category;const overlaps=t=>t.startDate<=(r.endDate||'9999-12-31')&&r.startDate<=(t.endDate||'9999-12-31');if(x.recurringCosts.some(t=>t.id!==r.id&&same(t)&&overlaps(t)))fail('Overlappende vaste kosten. Sluit het oude tarief af op de dag vóór het nieuwe tarief.');if(x.expenses.some(t=>same(t)&&(!t.date||(t.date>=r.startDate&&(!r.endDate||t.date<=r.endDate)))))fail('Deze vaste kosten overlappen met een werkelijke uitgave. Registreer dezelfde kosten slechts één keer.');}
 const dates=new Set();for(const r of x.homeTariffs){const k=JSON.stringify([r.vehicleId,r.effectiveDate]);if(dates.has(k))fail('Dubbele ingangsdatum thuislaadtarief');dates.add(k);}}
 return true;
}
function migrate(input){if(!input||typeof input!=='object')fail('Ongeldige back-up');if(input.schemaVersion===2){validate(input,true);return clone(input)}if(input.schemaVersion!==undefined&&input.schemaVersion!==1)fail('Onbekende back-upversie');validate(input);const x=clone(input);x.schemaVersion=2;for(const k of NEW){if(k in x)fail('Onverwachte verzameling: '+k);x[k]=[];}
 for(const v of x.vehicles){Object.assign(v,{status:v.saleDate?'sold':'active',purchaseKm:null,purchaseAmount:null,expectedYears:null,expectedResidual:null,saleKm:null,saleAmount:null});if(v.type!=='ev')continue;const a=sort(x.odometer.filter(r=>r.vehicleId===v.id));let last;
 for(let i=1;i<a.length;i++){const rate=a[i].homeRate??0.25;const effectiveDate=a[i-1].date;if(a[i].date===effectiveDate){a[i].legacySameDayRate=rate;continue;}if(rate!==last){x.homeTariffs.push({id:'legacy-'+v.id+'-'+i,vehicleId:v.id,effectiveDate,rate,source:a[i].homeRate===undefined?'legacy-default':'legacy-record'});last=rate;}}
 }validate(x,true);return x;}
// Tarief geldt vanaf de ingangsdatum. Periode [start,einde), gewogen naar dagen.
function periodRate(x,id,start,end){if(!day(start)||!day(end)||end<=start)return null;const a=x.homeTariffs.filter(r=>r.vehicleId===id).sort((a,b)=>a.effectiveDate.localeCompare(b.effectiveDate));let rate=null,at=Date.parse(start),sum=0;const stop=Date.parse(end);for(const r of a){const t=Date.parse(r.effectiveDate);if(t<=at){rate=r.rate;continue}if(t>=stop)break;if(rate===null)return null;sum+=(t-at)*rate;at=t;rate=r.rate;}return rate===null?null:(sum+(stop-at)*rate)/(stop-Date.parse(start));}
function importBackup(storage,input,{replace=false}={}){const x=migrate(input);const previous=storage.getItem(KEY);if(previous!==null&&!replace)fail('Bestaande v2-opslag: expliciete toestemming vereist');storage.setItem(KEY,JSON.stringify(x));return x;}
const api={KEY,validate,migrate,periodRate,importBackup};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.P03DataV2=api;
})(typeof globalThis!=='undefined'?globalThis:this);

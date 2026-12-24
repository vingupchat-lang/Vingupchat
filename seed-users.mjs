// Creates N test users in a STAGING project: loadtest1@example.test ... loadtestN@example.test
const url=process.env.SUPABASE_URL,key=process.env.SERVICE_KEY,N=+(process.env.N||500),pw=process.env.PASSWORD||'LoadTest#12345';
if(!url||!key){console.error('Set SUPABASE_URL and SERVICE_KEY');process.exit(1)}
let ok=0,fail=0;
for(let i=1;i<=N;i+=10){
  await Promise.all(Array.from({length:Math.min(10,N-i+1)},async(_,k)=>{
    const r=await fetch(url+'/auth/v1/admin/users',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({email:`loadtest${i+k}@example.test`,password:pw,email_confirm:true})});
    r.ok?ok++:fail++}));
  if(i%100===1)console.log('created',ok,'failed',fail)
}
console.log('done. created',ok,'failed (maybe already exist)',fail);

// Both roles use existing app sessions. No client-supplied student ID is trusted.
const headers={"access-control-allow-origin":"*","access-control-allow-headers":"content-type","access-control-allow-methods":"POST, OPTIONS","cache-control":"no-store","content-type":"application/json"};
Deno.serve(async req=>{
 const reply=(x:unknown,status=200)=>new Response(JSON.stringify(x),{headers,status});
 if(req.method==='OPTIONS')return reply(true);
 if(req.method!=='POST')return reply(false,405);
 try{
 const {token,op,item,page}=await req.json();
 if(typeof token!=='string'||token.length<10||token.length>8192||!['begin','count','list','exclude','clear'].includes(op))return reply(false,400);
 const digest_text=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token.trim())))).map(x=>x.toString(16).padStart(2,'0')).join('');
 const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
 const result=await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/vocab_review',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({digest_text,op,item:item||null,page_no:Number.isInteger(page)?page:0})});
 if(!result.ok)return reply(false,403);
 return reply(await result.json());
 }catch{return reply(false,400)}
});
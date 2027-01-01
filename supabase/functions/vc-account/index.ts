// Supabase Edge Function: vc-account
// One-time bootstrap. Configure VC_BOOTSTRAP_KEY as a Supabase secret before deploying.
// POST { action:"bootstrap", bootstrap_key:"...", password:"...", name:"Vice Chancellor" }
// Creates the fixed VC login only when it does not already exist.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const DOMAIN="@mclass.example.com";
const email=(id:string)=>String(id).trim().toLowerCase().replace(/[^a-z0-9]+/g,".").replace(/^\.|\.$/g,"")+DOMAIN;
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return reply({ok:true});
 if(req.method!=="POST")return reply({ok:false,message:"POST required"},405);
 try{
  const b=await req.json();
  const secret=Deno.env.get("VC_BOOTSTRAP_KEY");
  if(!secret||String(b.bootstrap_key||"")!==secret)return reply({ok:false,message:"Invalid bootstrap key"},403);
  const password=String(b.password||"");
  if(password.length<8)return reply({ok:false,message:"Choose a password of at least 8 characters"});
  const admin=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  if(b.action==="reset_password"){
   const {data:vc,error:lookupError}=await admin.from("users").select("auth_id").eq("reg_no_lower","vc").maybeSingle();
   if(lookupError)return reply({ok:false,message:lookupError.message},400);
   if(!vc?.auth_id)return reply({ok:false,message:"VC account was not found"},404);
   const {error:resetError}=await admin.auth.admin.updateUserById(vc.auth_id,{password});
   if(resetError)return reply({ok:false,message:resetError.message},400);
   return reply({ok:true,login_id:"VC",message:"VC password reset successfully. Sign in with the new password."});
  }
  if(b.action!=="bootstrap")return reply({ok:false,message:"Unsupported action"},400);
  const {data:existing}=await admin.from("users").select("id").eq("reg_no_lower","vc").limit(1);
  if(existing?.length)return reply({ok:false,message:"The VC account already exists. Use account recovery; do not create a second one."},409);
  const created=await admin.auth.admin.createUser({email:email("VC"),password,email_confirm:true});
  if(created.error)return reply({ok:false,message:created.error.message},400);
  const name=String(b.name||"Vice Chancellor").trim();
  const inserted=await admin.from("users").insert([{auth_id:created.data.user!.id,reg_no:"VC",reg_no_lower:"vc",name,role:"vc",course_group:null,university:"Gulu"}]).select("id").single();
  if(inserted.error||!inserted.data?.id){await admin.auth.admin.deleteUser(created.data.user!.id);return reply({ok:false,message:inserted.error?.message||"VC user record could not be created"},400)}
  const assignment=await admin.from("user_role_assignments").insert([{
   user_id:inserted.data.id,role_key:"vc",faculty_id:null,department_id:null,
   is_primary:true,status:"active"
  }]).select("id").single();
  if(assignment.error||!assignment.data?.id){
   await admin.from("users").delete().eq("id",inserted.data.id);
   await admin.auth.admin.deleteUser(created.data.user!.id);
   return reply({ok:false,message:"VC account setup requires the Officials Management database migration. The incomplete account was rolled back. "+(assignment.error?.message||"Role assignment was not created.")},409);
  }
  const history=await admin.from("user_role_assignment_history").insert([{
   assignment_id:assignment.data.id,user_id:inserted.data.id,role_key:"vc",
   event_type:"assigned",previous_status:null,new_status:"active",
   faculty_id:null,department_id:null
  }]);
  if(history.error){
   await admin.from("user_role_assignments").delete().eq("id",assignment.data.id);
   await admin.from("users").delete().eq("id",inserted.data.id);
   await admin.auth.admin.deleteUser(created.data.user!.id);
   return reply({ok:false,message:"VC role history could not be saved. The incomplete account was rolled back. "+history.error.message},500);
  }
  return reply({ok:true,login_id:"VC",message:"VC account created, linked to Supabase Auth, and assigned the active Vice Chancellor role. Change the password from MCLASS Settings after signing in."});
 }catch(e){return reply({ok:false,message:String((e as Error).message||e)},500)}
});

const SUPABASE_URL = 'https://ldqofnfgbduedpjfapty.supabase.co';

const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_9A8LWknFVUexXvVIMCH0MA_5_0K90iI';

let supabaseClient = null;
function initStrakaSupabase() {
  if(!supabaseClient && window.supabase?.createClient) {
    supabaseClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
  }
  return supabaseClient;
}
window.initStrakaSupabase=initStrakaSupabase;
initStrakaSupabase();

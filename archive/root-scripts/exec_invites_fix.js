import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://rfprkxtkvlvxxybqibui.supabase.co';
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI';

const supabase = createClient(supabaseUrl, supabaseKey);

async function fixInvites() {
  // We can't execute DDL directly from anon key usually, but let's check if we can call a function or just refresh schema.
  console.log("Refreshing schema cache...");
  const { data, error } = await supabase.rpc('reload_schema_cache');
  console.log("RPC result:", error ? error : data);
  
  // Let's test the query
  const testQuery = await supabase.from('workspace_invites').select('id, department').limit(1);
  console.log("Test query:", testQuery.error ? testQuery.error : testQuery.data);
}

fixInvites();

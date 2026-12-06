import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://rfprkxtkvlvxxybqibui.supabase.co';
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI';

const supabase = createClient(supabaseUrl, supabaseKey);

async function testRpc() {
  const { data, error } = await supabase.rpc('exec_sql', { sql: "SELECT 1;" });
  console.log("Error:", error);
  console.log("Data:", data);
}

testRpc();

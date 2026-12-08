import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://rfprkxtkvlvxxybqibui.supabase.co';
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

async function check() {
  const { data, error } = await supabase.from('organization_members').select('*').limit(1);
  console.log('organization_members:', data, error);
}

check();
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://rfprkxtkvlvxxybqibui.supabase.co';
const supabaseKey = 'sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI';
const supabase = createClient(supabaseUrl, supabaseKey);

async function check() {
  const { data, error } = await supabase.from('organization_members').select('*').limit(1);
  console.log('organization_members:', data, error);
}

check();
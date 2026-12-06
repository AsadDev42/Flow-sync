const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.VITE_SUPABASE_URL || 'https://rfprkxtkvlvxxybqibui.supabase.co',
  process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI'
);

async function test() {
  const { data, error } = await supabase.from('workspace_members').select('*').limit(1);
  console.log('workspace_members table:', error ? error.message : 'exists');
}

test();

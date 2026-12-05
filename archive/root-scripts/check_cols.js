const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.VITE_SUPABASE_URL || 'https://rfprkxtkvlvxxybqibui.supabase.co',
  process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI'
);

async function test() {
  const { data: pData, error: pError } = await supabase.from('projects').select('health').limit(1);
  console.log('Projects health column:', pError ? pError.message : 'exists');
  
  const { data: tData, error: tError } = await supabase.from('tasks').select('workspace_id').limit(1);
  console.log('Tasks workspace_id column:', tError ? tError.message : 'exists');
}

test();

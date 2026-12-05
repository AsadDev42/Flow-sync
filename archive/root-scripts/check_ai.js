import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://rfprkxtkvlvxxybqibui.supabase.co';
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI';
const supabase = createClient(supabaseUrl, supabaseKey);

async function check() {
  const { data, error } = await supabase.from('ai_conversations').select('id').limit(1);
  console.log('ai_conversations:', error ? error.message : 'exists');
  
  const { data: d2, error: e2 } = await supabase.from('ai_messages').select('id').limit(1);
  console.log('ai_messages:', e2 ? e2.message : 'exists');
}

check();
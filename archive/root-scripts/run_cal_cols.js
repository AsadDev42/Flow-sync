import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://rfprkxtkvlvxxybqibui.supabase.co';
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI';

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkCols() {
  const { data, error } = await supabase.rpc('get_table_columns', { table_name: 'calendar_events' });
  // wait we don't have get_table_columns. Let's just do a select.
  const { data: d, error: e } = await supabase.from('calendar_events').select('*').limit(1);
  fs.writeFileSync('cal_cols.json', JSON.stringify({d, e}));
}
checkCols();

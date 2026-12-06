import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://rfprkxtkvlvxxybqibui.supabase.co';
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI';

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkCols() {
  const { data, error } = await supabase.from('calendar_events').select('*').limit(1);
  if (error) {
    console.error("Error:", error);
  } else {
    console.log("Columns if empty:", data);
  }
}
checkCols();

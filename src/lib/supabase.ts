import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://rfprkxtkvlvxxybqibui.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI';

// Use untyped client to avoid strict generic inference conflicts across all tables.
// Type safety is enforced via TypeScript interfaces in database.types.ts
export const supabase = createClient(supabaseUrl, supabaseAnonKey);

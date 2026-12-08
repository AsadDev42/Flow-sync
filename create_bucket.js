const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.VITE_SUPABASE_URL || 'https://rfprkxtkvlvxxybqibui.supabase.co',
  process.env.VITE_SUPABASE_ANON_KEY
);

async function createBucket() {
  const { data, error } = await supabase.storage.createBucket('files', {
    public: true,
    allowedMimeTypes: ['image/*', 'video/*', 'application/pdf', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    fileSizeLimit: 52428800 // 50MB
  });
  if (error) {
    console.error('Error creating bucket:', error);
  } else {
    console.log('Bucket created:', data);
  }
}

createBucket();

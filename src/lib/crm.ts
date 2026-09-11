export const CRM_TOKEN = 'pit-b81e900a-e561-4f1b-a6e7-a66a65656eae';
export const CRM_BASE_URL = 'https://services.leadconnectorhq.com';
export const CRM_VERSION = '2021-07-28';

const headers = {
  'Authorization': `Bearer ${CRM_TOKEN}`,
  'Version': CRM_VERSION,
  'Content-Type': 'application/json',
  'Accept': 'application/json'
};

export const crmApi = {
  contacts: {
    list: async (locationId: string) => {
      const res = await fetch(`${CRM_BASE_URL}/contacts/?locationId=${locationId}`, { headers });
      if (!res.ok) throw new Error('Failed to fetch contacts');
      return res.json();
    },
    create: async (data: any) => {
      const res = await fetch(`${CRM_BASE_URL}/contacts/`, {
        method: 'POST',
        headers,
        body: JSON.stringify(data)
      });
      if (!res.ok) throw new Error('Failed to create contact');
      return res.json();
    },
    update: async (id: string, data: any) => {
      const res = await fetch(`${CRM_BASE_URL}/contacts/${id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(data)
      });
      if (!res.ok) throw new Error('Failed to update contact');
      return res.json();
    }
  },
  tasks: {
    list: async (contactId: string) => {
      const res = await fetch(`${CRM_BASE_URL}/contacts/${contactId}/tasks`, { headers });
      if (!res.ok) throw new Error('Failed to fetch tasks');
      return res.json();
    },
    create: async (contactId: string, data: any) => {
      const res = await fetch(`${CRM_BASE_URL}/contacts/${contactId}/tasks`, {
        method: 'POST',
        headers,
        body: JSON.stringify(data)
      });
      if (!res.ok) throw new Error('Failed to create task');
      return res.json();
    }
  },
  users: {
    list: async (locationId: string) => {
      const res = await fetch(`${CRM_BASE_URL}/users/?locationId=${locationId}`, { headers });
      if (!res.ok) throw new Error('Failed to fetch users');
      return res.json();
    }
  }
};

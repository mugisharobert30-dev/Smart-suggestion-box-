export const ADMIN_ROLES = ['admin', 'superadmin']
export const MANAGEMENT_ROLES = ['recipient', 'admin', 'superadmin']

export function isAdminRole(role?: string | null): boolean {
  return ADMIN_ROLES.includes((role || '').trim().toLowerCase())
}

export function isRecipientRole(role?: string | null): boolean {
  return (role || '').trim().toLowerCase() === 'recipient'
}

export function isManagementRole(role?: string | null): boolean {
  return MANAGEMENT_ROLES.includes((role || '').trim().toLowerCase())
}

export function generateReferenceNumber(): string {
  const date = new Date()
  const year = date.getFullYear().toString().slice(-2)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = new Uint8Array(8)

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }

  const random = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('')
  return `SG-${year}${month}${day}-${random}`
}

export function formatDate(dateString: string): string {
  const date = new Date(dateString)
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function suggestCategory(description: string): string {
  const text = description.toLowerCase()
  
  if (text.includes('safety') || text.includes('hazard') || text.includes('accident')) {
    return 'safety'
  }
  if (text.includes('welfare') || text.includes('benefit') || text.includes('health') || text.includes('leave')) {
    return 'employee_welfare'
  }
  if (text.includes('technology') || text.includes('software') || text.includes('system') || text.includes('computer') || text.includes('app')) {
    return 'technology'
  }
  if (text.includes('customer') || text.includes('service')) {
    return 'customer_service'
  }
  if (text.includes('cost') || text.includes('save') || text.includes('budget') || text.includes('expense')) {
    return 'cost_reduction'
  }
  if (text.includes('workplace') || text.includes('office') || text.includes('environment') || text.includes('facility')) {
    return 'workplace_improvement'
  }
  
  return 'other'
}

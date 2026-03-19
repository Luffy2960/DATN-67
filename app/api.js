// #region debug log
const DEBUG_ENDPOINT = 'http://127.0.0.1:7244/ingest/6be77c3d-c5f5-4922-96fe-8e7500cd11b7';
function debugLog(location, message, data) {
  const payload = {
    timestamp: Date.now(),
    location: location,
    message: message,
    data: data,
    runId: 'debug-run'
  };
  fetch(DEBUG_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }).catch(() => {});
}
// #endregion

// ==========================================
// CLINIC MANAGEMENT API CLIENT
// ==========================================
// Nếu có config.js load trước: dùng CLINIC_API_BASE_URL, không thì mặc định 6001
const API_BASE_URL = (typeof CLINIC_API_BASE_URL !== 'undefined' ? CLINIC_API_BASE_URL : 'http://localhost:6001/api');

// ==========================================
// AUTH TOKEN MANAGEMENT
// ==========================================

const Auth = {
  getToken: () => localStorage.getItem('clinic_token'),
  
  setToken: (token) => localStorage.setItem('clinic_token', token),
  
  removeToken: () => localStorage.removeItem('clinic_token'),
  
  getUser: () => {
    const user = localStorage.getItem('clinic_user');
    return user ? JSON.parse(user) : null;
  },
  
  setUser: (user) => localStorage.setItem('clinic_user', JSON.stringify(user)),
  
  removeUser: () => localStorage.removeItem('clinic_user'),
  
  isLoggedIn: () => !!localStorage.getItem('clinic_token')
};

// ==========================================
// HTTP REQUEST HELPER
// ==========================================

async function request(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  const token = Auth.getToken();
  
  // DEBUG: Log token info
  console.log(`[API Request] ${options.method || 'GET'} ${endpoint}`);
  console.log('[API Token]', token ? `Có (${token.substring(0, 20)}...)` : 'KHÔNG CÓ');
  console.log('[Auth.getToken()] trả về:', token);
  console.log('[localStorage clinic_token]:', localStorage.getItem('clinic_token'));
  
  // #region debug log - request start
  debugLog('api.js:request', 'API Request Started', {
    endpoint: endpoint,
    method: options.method || 'GET',
    hasToken: !!token,
    tokenPrefix: token ? token.substring(0, 20) : null
  });
  // #endregion
  
  const headers = {
    'Content-Type': 'application/json',
    ...(token && { 'Authorization': `Bearer ${token}` }),
    ...options.headers
  };
  
  try {
    const response = await fetch(url, {
      ...options,
      headers
    });
    
    const contentType = response.headers.get('content-type') || '';
    let data;
    if (contentType.includes('application/json')) {
      data = await response.json();
    } else {
      const text = await response.text();
      console.error('API returned non-JSON:', text.substring(0, 200));
      throw new Error(response.ok
        ? 'Phản hồi từ máy chủ không hợp lệ.'
        : 'Máy chủ gặp lỗi. Vui lòng thử lại sau hoặc liên hệ quản trị.');
    }
    
    if (!response.ok) {
      throw Object.assign(new Error(data?.message || data?.Message || 'Lỗi từ máy chủ'), { status: response.status, ...data });
    }
    
    return data;
  } catch (error) {
    console.error('API Error:', error);
    
    // #region debug log - error occurred
    debugLog('api.js:request:error', 'API Error Occurred', {
      endpoint: endpoint,
      errorMessage: error.message,
      errorStatus: error.status,
      hasToken: !!token
    });
    // #endregion
    
    if (error.status === 401) {
      // #region debug log - 401 detected, will redirect
      debugLog('api.js:request:401', '401 Unauthorized - Triggering Redirect to Login', {
        currentUrl: window.location.href,
        loginPath: window.location.pathname.indexOf('/app/') !== -1 ? '/pages/login.html' : 'pages/login.html'
      });
      // #endregion
      
      Auth.removeToken();
      Auth.removeUser();
      // Dùng đường dẫn từ root để tránh từ /app/ redirect thành /app/login.html (không tồn tại)
      const loginPath = window.location.pathname.indexOf('/app/') !== -1 ? '/pages/login.html' : 'pages/login.html';
      window.location.href = loginPath;
    }
    throw error;
  }
}

// ==========================================
// AUTH API
// ==========================================

const AuthAPI = {
  login: (username, password) => 
    request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    }),
  
  register: (data) => 
    request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  
  logout: () => {
    Auth.removeToken();
    Auth.removeUser();
  }
};

// ==========================================
// PATIENT API
// ==========================================

const PatientAPI = {
  getAll: () => request('/patients'),
  
  getById: (id) => request(`/patients/${id}`),
  
  search: (criteria) => request('/patients/search', {
    method: 'POST',
    body: JSON.stringify(criteria)
  }),
  
  create: (data) => request('/patients', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  update: (id, data) => request(`/patients/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  
  delete: (id) => request(`/patients/${id}`, { method: 'DELETE' }),
  
  getConditions: (patientId) => request(`/patients/${patientId}/conditions`),
  
  addCondition: (data) => request('/patients/conditions', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  // Get my appointments (for patient portal - Order Tracking)
  // Cache-bust để sau khi đặt lịch xong vào lại trang luôn thấy lịch mới
  getMyAppointments: () => request('/patients/my-appointments?t=' + Date.now())
};

// ==========================================
// DOCTOR API
// ==========================================

const DoctorAPI = {
  getAll: () => request('/doctors'),
  
  getById: (id) => request(`/doctors/${id}`),
  
  create: (data) => request('/doctors', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  update: (id, data) => request(`/doctors/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  
  delete: (id) => request(`/doctors/${id}`, { method: 'DELETE' })
};

// ==========================================
// SCHEDULE API
// ==========================================

const ScheduleAPI = {
  getShiftTemplates: () => request('/shifttemplates'),
  
  createShiftTemplate: (data) => request('/shifttemplates', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  getSchedules: (date, doctorId) => {
    const params = new URLSearchParams();
    if (date) params.append('date', date);
    if (doctorId) params.append('doctorId', doctorId);
    return request(`/schedules?${params.toString()}`);
  },
  
  createSchedule: (data) => request('/schedules', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  cancelSchedule: (id) => request(`/schedules/${id}/cancel`, { method: 'PUT' }),
  
  getAvailableSlots: (date, doctorId, specialty) => {
    const params = new URLSearchParams({ date: date });
    if (doctorId) params.append('doctorId', doctorId);
    if (specialty) params.append('specialty', specialty);
    return request(`/slots/available?${params.toString()}`);
  },
  
  getSlotsBySchedule: (scheduleId) => request(`/slots/schedule/${scheduleId}`),
  
  bookSlot: (slotId, patientId, appointmentId) => 
    request(`/slots/${slotId}/book?patientId=${patientId}&appointmentId=${appointmentId}`, { 
      method: 'POST' 
    })
};

// ==========================================
// VISIT API
// ==========================================

const VisitAPI = {
  getAll: () => request('/visits'),
  
  getById: (id) => request(`/visits/${id}`),
  
  createWalkIn: (data) => request('/visits/walkin', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  createScheduled: (data) => request('/visits/scheduled', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  updateStatus: (id, status, notes) => request(`/visits/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status, notes })
  }),
  
  updateExamination: (id, data) => request(`/visits/${id}/examination`, {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  
  createVitalSign: (data) => request('/visits/vitals', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  getVitalSigns: (visitId) => request(`/visits/${visitId}/vitals`),
  
  getHistory: (visitId) => request(`/visits/${visitId}/history`)
};

// ==========================================
// QUEUE API
// ==========================================

const QueueAPI = {
  getList: (doctorId) => {
    const url = doctorId ? `/queue?doctorId=${doctorId}` : '/queue';
    return request(url);
  },
  
  callNext: (doctorId, priority) => request('/queue/call', {
    method: 'POST',
    body: JSON.stringify({ doctorId, priority })
  })
};

// ==========================================
// NURSE API - Y tá / Điều dưỡng
// ==========================================

const NurseAPI = {
  // Lấy danh sách bệnh nhân chờ đo sinh hiệu (hàng đợi ưu tiên)
  getQueue: () => request('/nurse/queue'),
  
  // Lấy thông tin chi tiết bệnh nhân để đo sinh hiệu
  getPatientDetail: (visitId) => request(`/nurse/patient/${visitId}`),
  
  // Lưu chỉ số sinh tồn (tự động chuyển trạng thái sang Ready_For_Doctor)
  recordVitals: (data) => request('/nurse/vitals', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  // Lấy lịch sử sinh hiệu của bệnh nhân
  getVitals: (visitId) => request(`/nurse/vitals/${visitId}`),
  
  // Cập nhật trạng thái bệnh nhân (thủ công nếu cần)
  updateStatus: (visitId, status, notes) => request(`/nurse/status/${visitId}`, {
    method: 'PUT',
    body: JSON.stringify({ status, notes })
  })
};

// ==========================================
// SERVICE API (CLS)
// ==========================================

const ServiceAPI = {
  getAll: () => request('/services'),
  
  getById: (id) => request(`/services/${id}`),
  
  create: (data) => request('/services', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  update: (id, data) => request(`/services/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  
  delete: (id) => request(`/services/${id}`, { method: 'DELETE' }),
  
  getOrdersByVisit: (visitId) => request(`/serviceorders/visit/${visitId}`),
  
  createOrder: (data) => request('/serviceorders', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  updateOrderStatus: (id, status) => request(`/serviceorders/${id}/status?status=${status}`, {
    method: 'PUT'
  }),
  
  createLabResult: (data) => request('/serviceorders/results', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  getLabResult: (orderId) => request(`/serviceorders/results/${orderId}`)
};

// ==========================================
// MEDICINE API
// ==========================================

const MedicineAPI = {
  getAll: () => request('/medicines'),
  
  getById: (id) => request(`/medicines/${id}`),
  
  create: (data) => request('/medicines', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  update: (id, data) => request(`/medicines/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  
  delete: (id) => request(`/medicines/${id}`, { method: 'DELETE' }),
  
  getLowStock: () => request('/medicines/low-stock'),
  
  getReceipts: () => request('/inventory/receipts'),
  
  createReceipt: (data) => request('/inventory/receipts', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  getAdjustments: () => request('/inventory/adjustments'),
  
  createAdjustment: (data, userId) => request(`/inventory/adjustments?userId=${userId}`, {
    method: 'POST',
    body: JSON.stringify(data)
  })
};

// ==========================================
// PRESCRIPTION API
// ==========================================

const PrescriptionAPI = {
  getAll: () => request('/prescriptions'),
  
  getById: (id) => request(`/prescriptions/${id}`),
  
  getByVisit: (visitId) => request(`/prescriptions/visit/${visitId}`),
  
  create: (data) => request('/prescriptions', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  updateStatus: (id, status) => request(`/prescriptions/${id}/status?status=${status}`, {
    method: 'PUT'
  }),
  
  checkAllergy: (patientId, medicineId) => 
    request(`/prescriptions/check-allergy?patientId=${patientId}&medicineId=${medicineId}`),
  
  dispense: (prescriptionId, userId) => 
    request(`/prescriptions/${prescriptionId}/dispense?userId=${userId}`, { method: 'POST' })
};

// ==========================================
// APPOINTMENT API
// ==========================================

const AppointmentAPI = {
  getAll: () => request('/appointments'),
  
  getById: (id) => request(`/appointments/${id}`),
  
  create: (data) => request('/appointments', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  confirm: (id, data) => request(`/appointments/${id}/confirm`, {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  
  cancel: (id) => request(`/appointments/${id}/cancel`, { method: 'PUT' }),
  
  markNoShow: (id) => request(`/appointments/${id}/noshow`, { method: 'PUT' })
};

// ==========================================
// INVOICE API
// ==========================================

const InvoiceAPI = {
  create: (data) => request('/invoices', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  getById: (id) => request(`/invoices/${id}`),
  
  getByVisit: (visitId) => request(`/invoices/visit/${visitId}`),
  
  processPayment: (data) => request('/invoices/payment', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  
  getUnpaid: () => request('/invoices/unpaid')
};

// ==========================================
// REPORT API
// ==========================================

const ReportAPI = {
  getDashboard: () => request('/reports/dashboard'),
  
  getFinancial: (startDate, endDate) => 
    request(`/reports/financial?startDate=${startDate}&endDate=${endDate}`),
  
  getDiseaseStats: (year, month) => {
    const params = new URLSearchParams({ year });
    if (month) params.append('month', month);
    return request(`/reports/diseases?${params.toString()}`);
  }
};

// ==========================================
// RECEPTION API - Tiếp nhận bệnh nhân
// ==========================================

const ReceptionAPI = {
  // Check-in bệnh nhân (scheduled hoặc walk-in)
  checkIn: async (data) => {
    const response = await fetch(`${API_BASE_URL}/reception/checkin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${Auth.getToken()}`
      },
      body: JSON.stringify(data)
    });
    
    const result = await response.json();
    
    if (!response.ok) {
      throw { status: response.status, ...result };
    }
    
    return result;
  },
  
  // Chấp nhận đề xuất tạo walk-in khi đến trễ
  createWalkInFromLate: async (data) => {
    const response = await fetch(`${API_BASE_URL}/reception/walkin-from-late`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${Auth.getToken()}`
      },
      body: JSON.stringify(data)
    });
    
    const result = await response.json();
    
    if (!response.ok) {
      throw { status: response.status, ...result };
    }
    
    return result;
  },
  
  // Lấy gợi ý slot trống
  getAvailableSlots: async (specialty) => {
    const url = specialty 
      ? `${API_BASE_URL}/reception/available-slots?specialty=${encodeURIComponent(specialty)}`
      : `${API_BASE_URL}/reception/available-slots`;
      
    const response = await fetch(url, {
      headers: { 'Authorization': `Bearer ${Auth.getToken()}` }
    });
    
    const result = await response.json();
    
    if (!response.ok) {
      throw { status: response.status, ...result };
    }
    
    return result;
  }
};

// ==========================================
// UTILITY FUNCTIONS
// ==========================================

const Utils = {
  formatDate: (date) => {
    if (!date) return '';
    return new Date(date).toLocaleDateString('vi-VN');
  },
  
  formatDateTime: (date) => {
    if (!date) return '';
    return new Date(date).toLocaleString('vi-VN');
  },
  
  formatCurrency: (amount) => {
    if (!amount && amount !== 0) return '';
    return new Intl.NumberFormat('vi-VN', { 
      style: 'currency', 
      currency: 'VND' 
    }).format(amount);
  },
  
  showAlert: (message, type = 'info') => {
    const alertDiv = document.createElement('div');
    alertDiv.className = `alert alert-${type} alert-dismissible fade show position-fixed top-0 end-0 m-3`;
    alertDiv.style.zIndex = '9999';
    alertDiv.innerHTML = `
      ${message}
      <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
    `;
    document.body.appendChild(alertDiv);
    setTimeout(() => alertDiv.remove(), 5000);
  },
  
  showLoading: () => {
    const loader = document.createElement('div');
    loader.id = 'globalLoader';
    loader.className = 'position-fixed top-0 start-0 w-100 h-100 d-flex justify-content-center align-items-center';
    loader.style.background = 'rgba(0,0,0,0.5)';
    loader.style.zIndex = '9999';
    loader.innerHTML = '<div class="spinner-border text-light" role="status"></div>';
    document.body.appendChild(loader);
  },
  
  hideLoading: () => {
    const loader = document.getElementById('globalLoader');
    if (loader) loader.remove();
  },
  
  getStatusBadge: (status) => {
    const statusMap = {
      'Waiting': { class: 'bg-warning', text: 'Chờ khám' },
      'Examining': { class: 'bg-info', text: 'Đang khám' },
      'Pending_Results': { class: 'bg-secondary', text: 'Chờ kết quả' },
      'Results_Ready': { class: 'bg-primary', text: 'Có kết quả' },
      'Completed': { class: 'bg-success', text: 'Hoàn thành' },
      'Cancelled': { class: 'bg-danger', text: 'Đã hủy' },
      'Pending': { class: 'bg-warning', text: 'Chờ xác nhận' },
      'Paid': { class: 'bg-success', text: 'Đã thanh toán' },
      'Unpaid': { class: 'bg-danger', text: 'Chưa thanh toán' }
    };
    const info = statusMap[status] || { class: 'bg-secondary', text: status };
    return `<span class="badge ${info.class}">${info.text}</span>`;
  }
};

// Export to global scope
window.API = {
  Auth: Auth,
  Patient: PatientAPI,
  Doctor: DoctorAPI,
  Schedule: ScheduleAPI,
  Visit: VisitAPI,
  Queue: QueueAPI,
  Nurse: NurseAPI,
  Service: ServiceAPI,
  Medicine: MedicineAPI,
  Prescription: PrescriptionAPI,
  Appointment: AppointmentAPI,
  Invoice: InvoiceAPI,
  Report: ReportAPI,
  Reception: ReceptionAPI,
  Utils: Utils
};

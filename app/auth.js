// Auth & Authorization System for Clinic Management System
// RBAC: 1 user có thể có nhiều roles (roles[]). Mặc định không có role nhân viên = Bệnh nhân → trang chủ.
// Uses localStorage: 'clinic_token', 'clinic_user'

(function() {
  // Staff roles (không bao gồm patient) – thứ tự ưu tiên redirect (cao → thấp)
  var STAFF_ROLES_PRIORITY = ['admin', 'doctor', 'pharmacist', 'nurse', 'receptionist'];
  var ROLE_REDIRECTS = {
    admin: 'admin-dashboard.html',
    doctor: 'doctor-dashboard.html',
    nurse: 'nurse-dashboard.html',
    receptionist: 'receptionist-dashboard.html',
    pharmacist: 'pharmacist-dashboard.html'
  };

  // ===== UTILITY FUNCTIONS =====

  // Get paths based on current location
  function getPaths() {
    var path = (window.location.pathname || '').replace(/\\/g, '/').toLowerCase();
    var isApp = path.indexOf('/app/') !== -1;
    var isPages = path.indexOf('/pages/') !== -1;

    return {
      login: isApp ? '../pages/login.html' : (isPages ? 'login.html' : 'pages/login.html'),
      home: isApp ? '../pages/index.html' : (isPages ? 'index.html' : 'pages/index.html'),
      appRoot: isApp ? '.' : 'app'
    };
  }

  // Get stored user from localStorage
  function getStoredUser() {
    try {
      var raw = localStorage.getItem('clinic_user');
      if (!raw) return null;
      return typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch (e) {
      console.error('Error parsing user data:', e);
      return null;
    }
  }

  // Get display name from user object
  function getDisplayName(user) {
    if (!user) return 'User';
    return user.fullName || user.FullName || user.name || user.Name || user.username || 'User';
  }

  // Get user initials
  function getInitials(name) {
    if (!name) return 'U';
    var parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) || '').toUpperCase() + (parts[parts.length - 1].charAt(0) || '').toUpperCase();
  }

  // Normalize user.role (string) hoặc user.roles (array) → mảng roles lowercase
  function getRoles(user) {
    if (!user) return [];
    // Backend trả về Roles (array) và Role (string - primary)
    var roles = user.roles || user.Roles;
    if (Array.isArray(roles)) {
      // Nếu roles là mảng string trực tiếp
      if (roles.length > 0 && typeof roles[0] === 'string') {
        return roles.map(function(r) { return r.toString().toLowerCase(); });
      }
      // Nếu roles là mảng objects (có thể có name property)
      return roles.map(function(r) { return (r && r.name ? r.name : r).toString().toLowerCase(); });
    }
    var r = user.role || user.Role;
    if (r) return [r.toString().toLowerCase()];
    return [];
  }

  // Lấy danh sách role nhân viên (bỏ patient)
  function getStaffRoles(user) {
    var roles = getRoles(user);
    return roles.filter(function(r) { return STAFF_ROLES_PRIORITY.indexOf(r) !== -1; });
  }

  // Role ưu tiên cao nhất để redirect (1 user nhiều quyền → vào dashboard quan trọng nhất)
  function getPrimaryStaffRole(user) {
    var staff = getStaffRoles(user);
    for (var i = 0; i < STAFF_ROLES_PRIORITY.length; i++) {
      if (staff.indexOf(STAFF_ROLES_PRIORITY[i]) !== -1) return STAFF_ROLES_PRIORITY[i];
    }
    return null;
  }

  // User có ít nhất một trong các role được phép
  function hasAnyRole(user, allowedRoles) {
    var roles = getRoles(user);
    return allowedRoles.some(function(r) { return roles.indexOf(r.toLowerCase()) !== -1; });
  }

  // ===== AUTHENTICATION FUNCTIONS =====

  // Get API base URL
  function getApiBase() {
    if (typeof CLINIC_API_BASE_URL !== 'undefined') {
      return CLINIC_API_BASE_URL;
    }
    return 'http://localhost:6001/api';
  }

  // Login function - calls backend API
  window.clinicLogin = async function(username, password) {
    try {
      var apiBase = getApiBase();
      var response = await fetch(apiBase + '/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ Username: username, Password: password })
      });

      var data = await response.json();

      if (data.success) {
        localStorage.setItem('clinic_token', data.token);
        var rawUser = data.user || {};
        var normalizedUser = {};
        for (var k in rawUser) normalizedUser[k] = rawUser[k];
        var roles = getRoles(normalizedUser);
        if (roles.length === 0) roles = ['patient'];
        normalizedUser.roles = roles;
        normalizedUser.role = normalizedUser.role || (roles[0] && roles[0].toLowerCase()) || 'patient';
        localStorage.setItem('clinic_user', JSON.stringify(normalizedUser));

        var staffRoles = getStaffRoles(normalizedUser);
        var primaryStaff = getPrimaryStaffRole(normalizedUser);
        var redirectUrl;
        if (!primaryStaff) {
          // Bệnh nhân: không có quyền nhân viên → trang chủ công khai (pages/index.html)
          var path = (window.location.pathname || '').replace(/\\/g, '/').toLowerCase();
          var isPages = path.indexOf('/pages/') !== -1 || path.indexOf('pages') !== -1;
          redirectUrl = isPages ? 'index.html' : 'pages/index.html';
        } else if (staffRoles.length > 1 && typeof window.CLINIC_USE_WORKSPACE_CHOOSER !== 'undefined' && window.CLINIC_USE_WORKSPACE_CHOOSER) {
          // Nhiều quyền: chuyển đến trang chọn không gian làm việc (tùy chọn)
          var scriptEl = document.querySelector('script[src*="auth.js"]');
          var base = (scriptEl && scriptEl.src) ? scriptEl.src.replace(/[^/]*$/, '') : '';
          var path = (window.location.pathname || '').replace(/\\/g, '/').toLowerCase();
          redirectUrl = path.indexOf('/app/') !== -1 ? 'workspace-chooser.html' : 'app/workspace-chooser.html';
        } else {
          // Một quyền hoặc ưu tiên role cao nhất
          var dashboardFile = ROLE_REDIRECTS[primaryStaff] || 'admin-dashboard.html';
          var scriptEl = document.querySelector('script[src*="auth.js"]');
          if (scriptEl && scriptEl.src) {
            var scriptPath = scriptEl.src;
            var lastSlash = scriptPath.lastIndexOf('/');
            redirectUrl = (lastSlash !== -1 ? scriptPath.substring(0, lastSlash + 1) : scriptPath) + dashboardFile;
          } else {
            var path = (window.location.pathname || '').replace(/\\/g, '/').toLowerCase();
            var isPages = path.indexOf('/pages/') !== -1 || path.indexOf('pages') !== -1;
            redirectUrl = isPages ? '../app/' + dashboardFile : 'app/' + dashboardFile;
          }
        }
        window.location.href = redirectUrl;
        return { success: true, user: normalizedUser };
      } else {
        return { success: false, message: data.message || 'Đăng nhập thất bại' };
      }
    } catch (error) {
      console.error('Login error:', error);
      return { success: false, message: 'Lỗi kết nối server. Vui lòng thử lại.' };
    }
  };

  // Logout function
  window.clinicLogout = function() {
    localStorage.removeItem('clinic_token');
    localStorage.removeItem('clinic_user');

    var paths = getPaths();
    window.location.href = paths.login;
  };

  // Check if user is logged in
  window.isLoggedIn = function() {
    var token = localStorage.getItem('clinic_token');
    var user = getStoredUser();
    return !!(token && user);
  };

  // Get current user
  window.getCurrentUser = function() {
    return getStoredUser();
  };

  // RBAC helpers (để trang chọn workspace hoặc hiển thị menu theo role)
  window.getUserRoles = function() { return getRoles(getStoredUser()); };
  window.getUserStaffRoles = function() { return getStaffRoles(getStoredUser()); };
  window.getUserPrimaryRole = function() { return getPrimaryStaffRole(getStoredUser()); };
  window.userHasAnyRole = function(allowedRoles) { return hasAnyRole(getStoredUser(), allowedRoles); };

  // ===== ROUTE PROTECTION =====

  // Check if user has required role (hoặc 1 trong nhiều role)
  window.requireRole = function(requiredRoleOrList) {
    var user = getStoredUser();
    if (!user) {
      window.location.href = getPaths().login;
      return false;
    }
    var allowed = Array.isArray(requiredRoleOrList) ? requiredRoleOrList : [requiredRoleOrList];
    if (allowed.length && !hasAnyRole(user, allowed)) {
      var primary = getPrimaryStaffRole(user);
      var redirectPath = getPaths().home;
      if (primary && ROLE_REDIRECTS[primary]) {
        redirectPath = (window.location.pathname || '').indexOf('/app/') !== -1 ? ROLE_REDIRECTS[primary] : '../app/' + ROLE_REDIRECTS[primary];
      }
      alert('Bạn không có quyền truy cập khu vực này. Đang chuyển về trang của bạn...');
      window.location.href = redirectPath;
      return false;
    }
    return true;
  };

  // Protect current page - call this at start of each dashboard. allowedRoles: array
  window.protectRoute = function(allowedRoles) {
    var user = getStoredUser();
    var paths = getPaths();
    if (!user) {
      window.location.href = paths.login;
      return false;
    }
    if (allowedRoles && allowedRoles.length && !hasAnyRole(user, allowedRoles)) {
      alert('Bạn không có quyền truy cập khu vực này!');
      var primary = getPrimaryStaffRole(user);
      var redirectPath = paths.login;
      if (primary && ROLE_REDIRECTS[primary]) {
        redirectPath = (window.location.pathname || '').indexOf('/app/') !== -1 ? ROLE_REDIRECTS[primary] : '../app/' + ROLE_REDIRECTS[primary];
      } else {
        redirectPath = paths.home;
      }
      window.location.href = redirectPath;
      return false;
    }
    return true;
  };

  // ===== UI HELPERS =====

  // Apply user info to navbar
  function applyNavbarState() {
    var user = getStoredUser();
    var token = localStorage.getItem('clinic_token');

    // Update user name display
    var userNameEl = document.getElementById('userName');
    if (userNameEl && user) {
      userNameEl.textContent = getDisplayName(user);
    }

    // Update user avatar initials
    var userInitials = document.getElementById('userInitials');
    if (userInitials && user) {
      userInitials.textContent = getInitials(getDisplayName(user));
    }

    // Update role badge (hiển thị role chính nếu nhiều role)
    var roleBadge = document.getElementById('roleBadge');
    if (roleBadge && user) {
      var roleNames = {
        'admin': 'Quản trị',
        'doctor': 'Bác sĩ',
        'nurse': 'Điều dưỡng',
        'receptionist': 'Lễ tân',
        'pharmacist': 'Dược sĩ',
        'patient': 'Bệnh nhân'
      };
      var primary = getPrimaryStaffRole(user) || (getRoles(user)[0]) || user.role;
      roleBadge.textContent = roleNames[primary] || primary;
    }

    // Show/hide logout button
    var logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.style.display = token && user ? 'inline-flex' : 'none';
    }
  }

  // ===== NAVBAR AUTH HELPER =====
  // Hiển thị "Đăng nhập/Đăng ký" hoặc "Xin chào + User dropdown" trên navbar
  window.applyNavbarAuth = function() {
    var guestEl = document.getElementById('guestActions');
    var userEl = document.getElementById('userDropdown');
    if (!guestEl || !userEl) return;
    var loggedIn = typeof window.isLoggedIn === 'function' && window.isLoggedIn();
    if (loggedIn) {
      guestEl.style.display = 'none';
      userEl.style.display = '';
      var user = typeof window.getCurrentUser === 'function' ? window.getCurrentUser() : null;
      var name = user ? (user.fullName || user.FullName || user.name || user.Name || user.username || 'User') : 'User';
      var email = user ? (user.email || user.Email || user.username || '') : '';
      var parts = (name || '').trim().split(/\s+/);
      var initials = parts.length >= 2 ? (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase() : (name ? name.charAt(0).toUpperCase() : 'U');
      var navName = document.getElementById('navUserName');
      var navAvatar = document.getElementById('navUserAvatar');
      var navAvatarLarge = document.getElementById('navUserAvatarLarge');
      var navFullName = document.getElementById('navUserFullName');
      var navEmail = document.getElementById('navUserEmail');
      if (navName) navName.textContent = name;
      if (navAvatar) navAvatar.textContent = initials;
      if (navAvatarLarge) navAvatarLarge.textContent = initials;
      if (navFullName) navFullName.textContent = name;
      if (navEmail) navEmail.textContent = email;
    } else {
      guestEl.style.display = '';
      userEl.style.display = 'none';
    }
  };

  // Toggle user dropdown
  window.toggleUserDropdown = function() {
    var dd = document.getElementById('userDropdown');
    if (dd) dd.classList.toggle('open');
  };

  // Logout function exposed globally
  window.logout = function() {
    if (typeof window.clinicLogout === 'function') {
      window.clinicLogout();
    }
  };

  // ===== EVENT LISTENERS =====

  document.addEventListener('DOMContentLoaded', function() {
    try {
      applyNavbarState();
    } catch (e) {
      console.error('Auth init error:', e);
    }
  });

})();

import { useAuth } from '../context/AuthContext';

/**
 * Higher-order component for role-based access control
 */
export const withRole = (Component, requiredRole) => {
  return function WithRoleComponent(props) {
    const { user, hasRole } = useAuth();
    
    if (!user || !hasRole(requiredRole)) {
      return (
        <div style={{ padding: 20, textAlign: 'center' }}>
          <h3>Access Denied</h3>
          <p>You don't have permission to access this page.</p>
        </div>
      );
    }
    
    return <Component {...props} />;
  };
};

/**
 * Hook for checking permissions
 */
export const usePermission = (requiredPermission) => {
  const { hasPermission } = useAuth();
  return hasPermission(requiredPermission);
};

/**
 * Hook for checking roles
 */
export const useRole = (requiredRole) => {
  const { hasRole } = useAuth();
  return hasRole(requiredRole);
};

/**
 * Route guard component
 */
export const RouteGuard = ({ children, requiredRole, requiredPermission, fallback }) => {
  const { user, hasRole, hasPermission } = useAuth();
  
  if (!user) {
    return fallback || <div>Please login to access this page</div>;
  }
  
  if (requiredRole && !hasRole(requiredRole)) {
    return fallback || (
      <div style={{ padding: 20, textAlign: 'center' }}>
        <h3>Access Denied</h3>
        <p>Required role: {requiredRole}</p>
      </div>
    );
  }
  
  if (requiredPermission && !hasPermission(requiredPermission)) {
    return fallback || (
      <div style={{ padding: 20, textAlign: 'center' }}>
        <h3>Access Denied</h3>
        <p>Required permission: {requiredPermission}</p>
      </div>
    );
  }
  
  return children;
};

/**
 * Permission-based UI component
 */
export const Permission = ({ children, required, fallback = null }) => {
  const { hasPermission } = useAuth();
  
  if (!hasPermission(required)) {
    return fallback;
  }
  
  return children;
};

/**
 * Role-based UI component
 */
export const Role = ({ children, required, fallback = null }) => {
  const { hasRole } = useAuth();
  
  if (!hasRole(required)) {
    return fallback;
  }
  
  return children;
};

/**
 * Check if user can perform action on resource
 */
export const can = (action, resource, user) => {
  if (!user) return false;
  
  const policies = {
    admin: {
      '*': ['create', 'read', 'update', 'delete', 'export', 'reconcile']
    },
    analyst: {
      upload: ['create', 'read'],
      reconciliation: ['read', 'update'],
      records: ['read', 'update'],
      audit: ['read']
    },
    viewer: {
      '*': ['read']
    }
  };
  
  const userPolicies = policies[user.role];
  if (!userPolicies) return false;
  
  // Check specific resource permissions
  if (userPolicies[resource] && userPolicies[resource].includes(action)) {
    return true;
  }
  
  // Check wildcard permissions
  if (userPolicies['*'] && userPolicies['*'].includes(action)) {
    return true;
  }
  
  return false;
};

/**
 * Get all permissions for current user
 */
export const getUserPermissions = (user) => {
  if (!user) return [];
  
  const permissions = {
    admin: [
      'dashboard:view',
      'upload:create',
      'upload:read',
      'upload:delete',
      'reconciliation:run',
      'reconciliation:read',
      'reconciliation:update',
      'reconciliation:export',
      'audit:read',
      'audit:export',
      'users:manage',
      'settings:manage'
    ],
    analyst: [
      'dashboard:view',
      'upload:create',
      'upload:read',
      'reconciliation:read',
      'reconciliation:update',
      'audit:read'
    ],
    viewer: [
      'dashboard:view',
      'upload:read',
      'reconciliation:read',
      'audit:read'
    ]
  };
  
  return permissions[user.role] || [];
};

/**
 * Check if route is accessible for user
 */
export const isRouteAccessible = (path, user) => {
  if (!user) return false;
  
  const routePermissions = {
    '/dashboard': ['dashboard:view'],
    '/upload': ['upload:create', 'upload:read'],
    '/reconciliation': ['reconciliation:read'],
    '/audit': ['audit:read'],
    '/settings': ['settings:manage'],
    '/users': ['users:manage']
  };
  
  const userPermissions = getUserPermissions(user);
  
  for (const [route, requiredPerms] of Object.entries(routePermissions)) {
    if (path.startsWith(route)) {
      return requiredPerms.some(perm => userPermissions.includes(perm));
    }
  }
  
  return true; // Allow access to routes not explicitly listed
};

export default {
  withRole,
  usePermission,
  useRole,
  RouteGuard,
  Permission,
  Role,
  can,
  getUserPermissions,
  isRouteAccessible
};
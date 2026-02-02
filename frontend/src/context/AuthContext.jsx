import React, { createContext, useState, useContext, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

const AuthContext = createContext(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  // Always logged in as Admin
  const [user, setUser] = useState({
    _id: 'system_admin_id',
    name: 'System Admin',
    email: 'admin@smartrecon.sys',
    role: 'admin'
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Mock functions to maintain API compatibility
  const login = async () => ({ success: true });
  const logout = async () => { }; // No-op
  const register = async () => ({ success: true });
  const updateProfile = async (updates) => {
    setUser(prev => ({ ...prev, ...updates }));
    return { success: true };
  };
  const changePassword = async () => ({ success: true });

  const hasPermission = () => true; // Admin has all permissions
  const hasRole = () => true; // Valid for all roles in this simplified mode

  const value = {
    user,
    loading,
    error,
    login,
    logout,
    register,
    updateProfile,
    changePassword,
    hasPermission,
    hasRole
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

// Simplified HOC that just passes through
export const withAuth = (Component) => {
  return function WithAuthComponent(props) {
    return <Component {...props} />;
  };
};

// Simplified RBAC that always renders children
export const RBAC = ({ children }) => {
  return children;
};

export default AuthContext;
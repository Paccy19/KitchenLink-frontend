import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { fetchIdentity, switchWorkspace as switchWorkspaceRequest } from '../api/endpoints';
import { useAuth } from './AuthContext';
import { useVendor } from './VendorContext';
import { useDriver } from './DriverContext';

const IdentityContext = createContext(null);

export function IdentityProvider({ children }) {
  const { accessToken, activateWorkspaceSession: activateCustomerSession } = useAuth();
  const { authToken: vendorToken, activateWorkspaceSession: activateVendorSession } = useVendor();
  const { authToken: driverToken, activateWorkspaceSession: activateDriverSession } = useDriver();
  const { pathname } = useLocation();
  const activeRole = pathname.startsWith('/vendor-dashboard')
    ? 'vendor'
    : pathname.startsWith('/driver-dashboard')
      ? 'driver'
      : 'customer';
  // The dashboard's own session first; elsewhere whichever account is signed in.
  const activeToken = (activeRole === 'vendor' ? vendorToken : activeRole === 'driver' ? driverToken : accessToken)
    || accessToken || vendorToken || driverToken || null;
  const [identity, setIdentity] = useState(null);
  const [host, setHost] = useState(null);
  const [canAddBusiness, setCanAddBusiness] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!activeToken) {
      setIdentity(null);
      setWorkspaces([]);
      setHost(null);
      setCanAddBusiness(false);
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await fetchIdentity(activeToken);
      setIdentity(result.identity);
      setWorkspaces(result.workspaces || []);
      setHost(result.host || null);
      setCanAddBusiness(Boolean(result.can_add_business));
    } catch (requestError) {
      setError(requestError?.message || 'Could not load workspaces.');
    } finally {
      setLoading(false);
    }
  }, [activeToken]);

  const switchWorkspace = useCallback(async (membershipId) => {
    if (!activeToken) throw new Error('Sign in before switching workspaces.');
    const result = await switchWorkspaceRequest(membershipId, activeToken);
    if (result.workspace?.type === 'vendor') activateVendorSession(result);
    else if (result.workspace?.type === 'driver') activateDriverSession(result);
    else activateCustomerSession(result);
    return result;
  }, [activeToken, activateCustomerSession, activateDriverSession, activateVendorSession]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <IdentityContext.Provider value={{ identity, workspaces, host, canAddBusiness, token: activeToken, loading, error, refresh, switchWorkspace }}>
      {children}
    </IdentityContext.Provider>
  );
}

export const useIdentity = () => {
  const context = useContext(IdentityContext);
  if (!context) throw new Error('useIdentity must be used inside IdentityProvider');
  return context;
};

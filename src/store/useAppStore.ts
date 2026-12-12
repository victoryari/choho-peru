import { create } from 'zustand';
import { User, Product, Quote, QuoteItem, Telemetry, TravelExpense, RolePermission, PurchaseOrder, Categoria } from '../types';

export const getUserPermissions = (user: User | null, rolesList: RolePermission[] = []) => {
  if (!user) {
    return { dashboard: false, catalog: true, inventory: false, quotes: false, maintenance: false, telemetry: false, expenses: false, travelBudgets: false, purchases: false, receivables: false, discounts: false, commissions: false, sync: false, admin: false, picking: false, shippingGuides: false, kardex: false, transportAgencies: false };
  }
  const roleLower = (user.role || "").trim().toLowerCase();
  
  if (rolesList && rolesList.length > 0) {
    const dynamicRole = rolesList.find(r => (r.name || "").trim().toLowerCase() === roleLower);
    if (dynamicRole && dynamicRole.permissions) {
      const p = dynamicRole.permissions;
      return {
        catalog: p.catalog ?? true,
        quotes: p.quotes ?? true,
        maintenance: p.maintenance ?? (p.admin ?? false),
        inventory: p.inventory ?? false,
        telemetry: p.telemetry ?? false,
        expenses: p.expenses ?? false,
        travelBudgets: p.travelBudgets ?? (p.admin ?? false),
        purchases: p.purchases ?? p.inventory ?? false,
        receivables: p.receivables ?? false,
        discounts: p.discounts ?? (p.admin ?? false),
        commissions: p.commissions ?? (p.admin ?? false),
        sync: p.sync ?? true,
        admin: p.admin ?? false,
        dashboard: p.dashboard ?? (p.admin || roleLower.includes("admin") || roleLower.includes("finanza")),
        billing: p.billing ?? false,
        // Roles guardados antes de existir estos permisos heredan del acceso a inventario.
        picking: p.picking ?? p.inventory ?? false,
        shippingGuides: p.shippingGuides ?? p.picking ?? p.inventory ?? false,
        kardex: p.kardex ?? p.inventory ?? false,
        transportAgencies: p.transportAgencies ?? (p.quotes || p.shippingGuides || p.admin || false)
      };
    }
  }

  if (roleLower === "admin general" || roleLower.includes("admin") || roleLower.includes("gerencia")) {
    return { dashboard: true, catalog: true, inventory: true, quotes: true, maintenance: true, telemetry: true, expenses: true, travelBudgets: true, purchases: true, receivables: true, discounts: true, commissions: true, sync: true, admin: true, billing: true, picking: true, shippingGuides: true, kardex: true, transportAgencies: true };
  }
  if (roleLower.includes("contab")) {
    return { dashboard: false, catalog: false, inventory: false, quotes: true, maintenance: false, telemetry: false, expenses: true, travelBudgets: true, purchases: false, receivables: true, discounts: false, commissions: true, sync: true, admin: false, billing: true, picking: false, shippingGuides: false, kardex: false, transportAgencies: false };
  }
  if (roleLower === "jefe de finanzas" || roleLower.includes("finanza")) {
    return { dashboard: true, catalog: true, inventory: false, quotes: true, maintenance: false, telemetry: true, expenses: true, travelBudgets: true, purchases: false, receivables: true, discounts: true, commissions: true, sync: true, admin: false, billing: true, picking: false, shippingGuides: false, transportAgencies: true };
  }
  if (roleLower === "jefe de almacén" || roleLower.includes("almacen") || roleLower.includes("logística")) {
    return { dashboard: false, catalog: true, inventory: true, quotes: false, maintenance: true, telemetry: false, expenses: false, travelBudgets: false, purchases: true, receivables: false, discounts: false, commissions: false, sync: true, admin: false, billing: false, picking: true, shippingGuides: true, kardex: true, transportAgencies: true };
  }
  if (roleLower === "ventas" || roleLower.includes("ventas") || roleLower.includes("comercial") || roleLower.includes("asesor")) {
    return { dashboard: true, catalog: true, inventory: false, quotes: true, maintenance: false, telemetry: true, expenses: true, travelBudgets: false, purchases: false, receivables: false, discounts: false, commissions: false, sync: true, admin: false, billing: false, picking: false, shippingGuides: false, transportAgencies: true };
  }
  return { dashboard: false, catalog: true, inventory: false, quotes: true, maintenance: false, telemetry: true, expenses: true, travelBudgets: false, purchases: false, receivables: false, discounts: false, commissions: false, sync: true, admin: false, billing: false, picking: false, shippingGuides: false, transportAgencies: true };
};

/**
 * Retorna la ruta inicial y por defecto adecuada según los permisos otorgados al usuario.
 */
export const getDefaultRouteForUser = (user: User | null, rolesList: RolePermission[] = []): string => {
  if (!user) return "/";
  const perms = getUserPermissions(user, rolesList);
  const roleLower = (user.role || "").toLowerCase();

  // Destinos específicos por perfil de trabajo
  if (roleLower.includes("contab") && perms.billing) return "/billing";
  if (roleLower.includes("contab") && perms.travelBudgets) return "/travel-budgets";
  if (roleLower.includes("almacen") && (perms.inventory || perms.purchases)) return "/inventory";
  if ((roleLower.includes("asesor") || roleLower.includes("venta")) && perms.dashboard) return "/";
  if ((roleLower.includes("asesor") || roleLower.includes("venta")) && perms.catalog) return "/catalog";
  if (roleLower.includes("admin") && perms.dashboard) return "/";

  // Prioridad según permisos habilitados
  if (perms.dashboard) return "/";
  if (perms.travelBudgets) return "/travel-budgets";
  if (perms.expenses) return "/expenses";
  if (perms.catalog) return "/catalog";
  if (perms.inventory || perms.purchases) return "/inventory";
  if (perms.quotes) return "/quotes";
  if (perms.receivables) return "/receivables";
  if (perms.billing) return "/billing";
  if (perms.discounts) return "/discounts";
  if (perms.commissions) return "/commissions";
  if (perms.telemetry) return "/telemetry";
  if (perms.sync) return "/sync";
  if (perms.admin) return "/admin";
  return "/travel-budgets";
};

interface AppState {
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
  toggleTheme: () => void;
  
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  isLoggedIn: boolean;
  setIsLoggedIn: (isLoggedIn: boolean) => void;
  
  products: Product[];
  setProducts: (products: Product[]) => void;
  categorias: Categoria[];
  setCategorias: (categorias: Categoria[]) => void;
  quotes: Quote[];
  setQuotes: (quotes: Quote[]) => void;
  users: User[];
  setUsers: (users: User[]) => void;
  telemetry: Telemetry[];
  setTelemetry: (telemetry: Telemetry[]) => void;
  expenses: TravelExpense[];
  setExpenses: (expenses: TravelExpense[]) => void;
  rolesList: RolePermission[];
  setRolesList: (roles: RolePermission[]) => void;
  
  purchases: PurchaseOrder[];
  setPurchases: (purchases: PurchaseOrder[]) => void;
  receivables: any[];
  setReceivables: (receivables: any[]) => void;
  maintenanceOrders: import('../types').MaintenanceOrder[];
  setMaintenanceOrders: (orders: import('../types').MaintenanceOrder[]) => void;
  travelBudgets: import('../types').TravelBudget[];
  setTravelBudgets: (budgets: import('../types').TravelBudget[]) => void;
  discountRules: import('../types').DiscountRule[];
  setDiscountRules: (rules: import('../types').DiscountRule[]) => void;
  commissions: import('../types').Commission[];
  setCommissions: (commissions: import('../types').Commission[]) => void;

  budgetItems: QuoteItem[];
  setBudgetItems: (items: QuoteItem[]) => void;
  offlinePendingQuotes: Quote[];
  setOfflinePendingQuotes: (quotes: Quote[]) => void;
  isOfflineMode: boolean;
  setIsOfflineMode: (status: boolean) => void;
  
  selectedProduct: Product | null;
  setSelectedProduct: (product: Product | null) => void;

  companySettings: import('../types').CompanySettings | null;
  setCompanySettings: (settings: import('../types').CompanySettings) => void;
  isLiveGpsActive: boolean;
  setIsLiveGpsActive: (active: boolean) => void;
  liveGpsCoords: { lat: number; lng: number; speed: number; accuracy: number; updatedAt: string } | null;
  setLiveGpsCoords: (coords: { lat: number; lng: number; speed: number; accuracy: number; updatedAt: string } | null) => void;
  liveGpsError: string | null;
  setLiveGpsError: (err: string | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  theme: (localStorage.getItem("choho_theme") as 'light' | 'dark') || 'light',
  setTheme: (theme) => {
    localStorage.setItem("choho_theme", theme);
    set({ theme });
  },
  toggleTheme: () => set((state) => {
    const newTheme = state.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem("choho_theme", newTheme);
    return { theme: newTheme };
  }),
  
  currentUser: (() => {
    try {
      const savedUser = localStorage.getItem("choho_user");
      return savedUser ? JSON.parse(savedUser) : null;
    } catch { return null; }
  })(),
  setCurrentUser: (user) => set({ currentUser: user }),
  
  isLoggedIn: Boolean(localStorage.getItem("choho_user") && localStorage.getItem("choho_token")),
  setIsLoggedIn: (isLoggedIn) => set({ isLoggedIn }),
  
  products: [],
  setProducts: (products) => set({ products }),
  categorias: [],
  setCategorias: (categorias) => set({ categorias }),
  quotes: [],
  setQuotes: (quotes) => set({ quotes }),
  users: [],
  setUsers: (users) => set({ users }),
  telemetry: [],
  setTelemetry: (telemetry) => set({ telemetry }),
  expenses: [],
  setExpenses: (expenses) => set({ expenses }),
  rolesList: (() => {
    try {
      const saved = localStorage.getItem("choho_roles");
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  })(),
  setRolesList: (rolesList) => {
    try { localStorage.setItem("choho_roles", JSON.stringify(rolesList)); } catch {}
    set({ rolesList });
  },
  
  purchases: [],
  setPurchases: (purchases) => set({ purchases }),
  receivables: [],
  setReceivables: (receivables) => set({ receivables }),
  
  maintenanceOrders: [],
  setMaintenanceOrders: (orders) => set({ maintenanceOrders: orders }),
  travelBudgets: [],
  setTravelBudgets: (budgets) => set({ travelBudgets: budgets }),
  discountRules: [],
  setDiscountRules: (rules) => set({ discountRules: rules }),
  commissions: [],
  setCommissions: (commissions) => set({ commissions }),

  budgetItems: [],
  setBudgetItems: (budgetItems) => set({ budgetItems }),
  offlinePendingQuotes: [],
  setOfflinePendingQuotes: (offlinePendingQuotes) => set({ offlinePendingQuotes }),
  isOfflineMode: !navigator.onLine,
  setIsOfflineMode: (isOfflineMode) => set({ isOfflineMode }),
  
  selectedProduct: null,
  setSelectedProduct: (selectedProduct) => set({ selectedProduct }),

  companySettings: null,
  setCompanySettings: (companySettings) => set({ companySettings }),
  isLiveGpsActive: false,
  setIsLiveGpsActive: (isLiveGpsActive) => set({ isLiveGpsActive }),
  liveGpsCoords: null,
  setLiveGpsCoords: (liveGpsCoords) => set({ liveGpsCoords }),
  liveGpsError: null,
  setLiveGpsError: (liveGpsError) => set({ liveGpsError }),
}));

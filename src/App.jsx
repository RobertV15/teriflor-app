import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { supabase } from "./lib/supabase";

const STORAGE_KEY = "teriflor_studio_v1";
const ADMIN_FACEID_KEY = "teriflor_admin_faceid_v1";
const DEFAULT_PIN = "1234";
const SESSION_DURATION_MS = 15 * 60 * 1000;
const CUT_TTL_MS = 24 * 60 * 60 * 1000;
const TARGET_RIGHT_TURNS_DEG = 3 * 360;

const cloudEnabled = Boolean(supabase && typeof supabase.from === "function");

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl border border-rose-400/40 bg-zinc-900 p-6 space-y-4">
            <h2 className="text-xl font-bold text-rose-300">
              Error al renderizar Teriflor
            </h2>
            <p className="text-xs text-zinc-300 break-words">
              {String(this.state.error?.message || this.state.error)}
            </p>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem(STORAGE_KEY);
                } catch {}
                this.setState({ error: null });
                window.location.reload();
              }}
              className="w-full py-3 rounded-full font-bold text-xs bg-amber-300 text-zinc-950"
            >
              Limpiar caché local y recargar
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const normalizeCedula = (val = "") =>
  String(val || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");

function readAdminFaceId() {
  try {
    const raw = localStorage.getItem(ADMIN_FACEID_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeAdminFaceId(record) {
  try {
    if (record) localStorage.setItem(ADMIN_FACEID_KEY, JSON.stringify(record));
    else localStorage.removeItem(ADMIN_FACEID_KEY);
  } catch {}
}

const mapClientToDb = (c) => {
  const cleanCedula = normalizeCedula(c?.cedula || "");
  const cleanName = String(c?.name || "").trim();
  const slugSource =
    cleanCedula || cleanName || String(c?.phone || "").trim() || "anon";
  const id =
    c?.id ||
    `tcli_${slugSource.toLowerCase().replace(/[^a-z0-9]+/g, "_") || "anon"}`;
  return {
    id,
    cedula: cleanCedula,
    name: cleanName,
    phone: String(c?.phone || "").trim(),
    email: String(c?.email || "").trim(),
    total_spent_usd: Number(c?.totalSpentUSD || 0),
    visits: Array.isArray(c?.visits) ? c.visits : [],
    updated_at: new Date().toISOString(),
  };
};

const mapClientFromDb = (row = {}) => ({
  id: row.id || `tcli_${Math.random().toString(36).slice(2, 7)}`,
  cedula: normalizeCedula(row.cedula || ""),
  name: row.name || row.nombre || "",
  phone: row.phone || row.telefono || "",
  email: row.email || row.correo || "",
  totalSpentUSD: Number(row.total_spent_usd ?? row.totalSpentUSD ?? 0),
  visits: Array.isArray(row.visits) ? row.visits : [],
});

const mapPedidoToDb = (a = {}) => ({
  id: a.id,
  client_name: a.clientName || "",
  phone: a.phone || "",
  email: a.email || "",
  service_id: a.serviceId || "",
  service_name: a.serviceName || "",
  model_style: a.modelStyle || "",
  price_usd: Number(a.priceUSD || 0),
  date: a.date || "",
  time: a.time || "",
  note: a.note || "",
  payment_channel: a.paymentChannel || "",
  reference: a.reference || "",
  cedula: normalizeCedula(a.cedula || ""),
  has_receipt: Boolean(a.hasReceipt),
  status: a.status || "por_confirmar",
  created_at: a.createdAt || new Date().toISOString(),
});

const mapPedidoFromDb = (row = {}) => ({
  id: row.id || `tapt_${Math.random().toString(36).slice(2, 7)}`,
  clientName: row.client_name || row.clientName || "",
  phone: row.phone || "",
  email: row.email || "",
  serviceId: row.service_id || row.serviceId || "",
  serviceName: row.service_name || row.serviceName || "",
  modelStyle: row.model_style || row.modelStyle || "",
  priceUSD: Number(row.price_usd ?? row.priceUSD ?? 0),
  date: row.date || "",
  time: row.time || "",
  note: row.note || "",
  paymentChannel: row.payment_channel || row.paymentChannel || "",
  reference: row.reference || "",
  cedula: normalizeCedula(row.cedula || ""),
  hasReceipt: Boolean(row.has_receipt ?? row.hasReceipt),
  status: row.status || "por_confirmar",
  createdAt: row.created_at || row.createdAt || "",
});

const INITIAL_SERVICES = [
  {
    id: "ts1",
    name: "Ramo Clásico de Rosas",
    priceUSD: 18,
    durationMin: 30,
    desc: "Rosas frescas seleccionadas, follaje fino, envoltura elegante y tarjeta.",
    img: "https://images.unsplash.com/photo-1518895949257-7621c3c786d7?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "ts2",
    name: "Box Floral con Dedicatoria",
    priceUSD: 24,
    durationMin: 30,
    desc: "Caja estructurada con flores de temporada, espuma hidratante y mensaje.",
    img: "https://images.unsplash.com/photo-1561181286-d3fee7d55364?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "ts3",
    name: "Detalle Floral Express",
    priceUSD: 12,
    durationMin: 15,
    desc: "Mini bouquet o detalle fresco listo para entrega o retiro rápido.",
    img: "https://images.unsplash.com/photo-1490750967868-88aa4486c946?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "ts4",
    name: "Arreglo Premium Aniversario",
    priceUSD: 35,
    durationMin: 60,
    desc: "Composición floral de alto impacto con rosas, lirios y acabado festivo.",
    img: "https://images.unsplash.com/photo-1526047932273-341f2a7631f9?auto=format&fit=crop&w=600&q=80",
  },
];

const INITIAL_FEATURED_CUTS = [
  {
    id: "tfc1",
    name: "Bouquet Rosas & Eucalipto",
    serviceId: "ts1",
    img: "https://images.unsplash.com/photo-1518895949257-7621c3c786d7?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "tfc2",
    name: "Caja Romántica Teriflor",
    serviceId: "ts2",
    img: "https://images.unsplash.com/photo-1561181286-d3fee7d55364?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "tfc3",
    name: "Primavera en Florero",
    serviceId: "ts3",
    img: "https://images.unsplash.com/photo-1490750967868-88aa4486c946?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "tfc4",
    name: "Arreglo Festivo Dorado",
    serviceId: "ts4",
    img: "https://images.unsplash.com/photo-1526047932273-341f2a7631f9?auto=format&fit=crop&w=600&q=80",
  },
];

const INITIAL_PRODUCTS = [
  {
    id: "tp1",
    name: "Chocolates Finos x8",
    priceUSD: 8,
    stock: 10,
    img: "https://images.unsplash.com/photo-1549007994-cb92caebd54b?auto=format&fit=crop&w=600&q=80",
    desc: "Bombones artesanales para acompañar cualquier entrega.",
  },
  {
    id: "tp2",
    name: "Tarjeta y Cinta Dedicatoria",
    priceUSD: 3,
    stock: 25,
    img: "https://images.unsplash.com/photo-1513201099705-a9746e1e201f?auto=format&fit=crop&w=600&q=80",
    desc: "Papel texturizado y lazo decorativo de temporada.",
  },
];

const DEFAULT_BG =
  "https://images.unsplash.com/photo-1487530811168-75b5e86355a7?auto=format&fit=crop&w=1400&q=80";

const COLOR_PALETTES = {
  navidad: {
    id: "navidad",
    label: "Navidad Liquid Glass",
    bgBase: "#070D0A",
    borderClass: "border-emerald-300/25",
    accentText: "text-amber-300",
    mutedAccentText: "text-rose-300",
    primaryBtn:
      "bg-gradient-to-r from-rose-500/90 via-amber-300/95 to-emerald-400/90 text-zinc-950 border border-white/40",
    secondaryPillBtn:
      "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border border-white/20",
    activePill:
      "bg-gradient-to-r from-rose-500/30 to-emerald-500/25 text-amber-200 border border-amber-300/45",
    badgeSoft: "bg-emerald-500/15 text-emerald-200 border-emerald-300/30",
    glowClass: "shadow-[0_18px_45px_rgba(6,78,59,0.35)]",
  },
  fintech_oceano: {
    id: "fintech_oceano",
    label: "Océano Fintech",
    bgBase: "#050B0E",
    borderClass: "border-sky-400/30",
    accentText: "text-sky-300",
    mutedAccentText: "text-emerald-300",
    primaryBtn:
      "bg-gradient-to-r from-sky-400 via-teal-300 to-emerald-300 text-slate-950",
    secondaryPillBtn:
      "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border border-white/20",
    activePill: "bg-sky-400/20 text-sky-200 border border-sky-300/45",
    badgeSoft: "bg-sky-400/15 text-sky-200 border-sky-300/35",
    glowClass: "shadow-[0_18px_45px_rgba(2,132,199,0.2)]",
  },
};

const SNOWFLAKES = [
  { id: 0, left: "8%", size: "16px", duration: "9.5s", delay: "0s", drift: "14px" },
  { id: 1, left: "22%", size: "18px", duration: "12s", delay: "-3s", drift: "-18px" },
  { id: 2, left: "38%", size: "15px", duration: "8.5s", delay: "-5s", drift: "12px" },
  { id: 3, left: "54%", size: "18px", duration: "11s", delay: "-2s", drift: "-12px" },
  { id: 4, left: "70%", size: "16px", duration: "10s", delay: "-6s", drift: "16px" },
  { id: 5, left: "86%", size: "18px", duration: "12.5s", delay: "-4s", drift: "-15px" },
];

const getDayKey = (ts = Date.now()) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
};

const normalizePhoneDigits = (phone = "") => String(phone).replace(/\D/g, "");
const isValidEmail = (email = "") =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email).trim());

const appendLog = (prev, moduleName, actionText) => [
  {
    id: "tlog_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    timestamp: new Date().toLocaleString("es-VE"),
    module: moduleName,
    action: actionText,
  },
  ...(prev?.activityHistory || []),
];

const defaultState = {
  bcvRate: 50,
  bcvLastSync: "",
  bgImage: DEFAULT_BG,
  companyLogo: "",
  paletteId: "navidad",
  snowEnabled: true,
  adminPin: DEFAULT_PIN,
  commissionRatePercent: 1,
  settledCommissionDays: {},
  barberWhatsapp: "584120000000",
  storeBank: {
    bankName: "Banco de Venezuela",
    accountOrPhone: "04120000000",
    idNumber: "V-00000000",
    holderName: "Teriflor",
  },
  services: INITIAL_SERVICES,
  featuredCuts: INITIAL_FEATURED_CUTS,
  products: INITIAL_PRODUCTS,
  scheduleConfig: {
    openHour: "09:00",
    closeHour: "19:00",
    lunchStart: "12:30",
    lunchEnd: "13:30",
  },
  clients: [],
  appointments: [],
  fiados: [],
  clientSession: null,
  activityHistory: [],
};

function toMinutes(hhmm) {
  const [h, m] = String(hhmm || "09:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function toHHMM(totalMin) {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function buildHalfHourSlots(config = {}) {
  const start = toMinutes(config.openHour || "09:00");
  const end = toMinutes(config.closeHour || "19:00");
  const lunchS = toMinutes(config.lunchStart || "12:30");
  const lunchE = toMinutes(config.lunchEnd || "13:30");
  const slots = [];
  for (let t = start; t + 30 <= end; t += 30) {
    if (!(t >= lunchS && t < lunchE)) slots.push(toHHMM(t));
  }
  return slots;
}

function TeriflorAppInner() {
  const [state, setState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return defaultState;
      const parsed = JSON.parse(saved);
      return {
        ...defaultState,
        ...(parsed && typeof parsed === "object" ? parsed : {}),
        services:
          Array.isArray(parsed?.services) && parsed.services.length
            ? parsed.services
            : INITIAL_SERVICES,
        featuredCuts:
          Array.isArray(parsed?.featuredCuts) && parsed.featuredCuts.length
            ? parsed.featuredCuts
            : INITIAL_FEATURED_CUTS,
        products:
          Array.isArray(parsed?.products) && parsed.products.length
            ? parsed.products
            : INITIAL_PRODUCTS,
        clients: Array.isArray(parsed?.clients) ? parsed.clients : [],
        appointments: Array.isArray(parsed?.appointments)
          ? parsed.appointments
          : [],
        fiados: Array.isArray(parsed?.fiados) ? parsed.fiados : [],
      };
    } catch {
      return defaultState;
    }
  });

  const [cloudStatus, setCloudStatus] = useState(
    cloudEnabled ? "Supabase listo" : "Modo local"
  );
  const [adminFaceId, setAdminFaceId] = useState(() => readAdminFaceId());
  const [now, setNow] = useState(Date.now());
  const [mode, setMode] = useState("cliente");
  const [navTab, setNavTab] = useState("entrada");

  const [dragState, setDragState] = useState(null);
  const [showSanta, setShowSanta] = useState(false);
  const dragInfoRef = useRef(null);

  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [adminTab, setAdminTab] = useState("resumen");

  const [authForm, setAuthForm] = useState({
    cedula: "",
    name: "",
    phone: "",
    email: "",
    needsRegistration: false,
  });
  const [authNotice, setAuthNotice] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const todayObj = new Date(now);
  const [selectedDay, setSelectedDay] = useState(todayObj.getDate());
  const selectedDateStr = `${todayObj.getFullYear()}-${String(
    todayObj.getMonth() + 1
  ).padStart(2, "0")}-${String(selectedDay).padStart(2, "0")}`;

  const [booking, setBooking] = useState({
    serviceId: INITIAL_SERVICES[0].id,
    time: "09:00",
    note: "",
    paymentChannel: "Pago Móvil",
    reference: "",
    cedula: "",
  });
  const [bookingMsg, setBookingMsg] = useState("");
  const [lastWhatsappUrl, setLastWhatsappUrl] = useState("");
  const [bcvInput, setBcvInput] = useState(String(state.bcvRate || 50));

  useEffect(() => {
    writeAdminFaceId(adminFaceId);
  }, [adminFaceId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }, [state]);

  const syncTasaBcvToCloud = useCallback(async (rateValue) => {
    if (!cloudEnabled) return;
    const numRate = Number(rateValue);
    if (Number.isNaN(numRate) || numRate <= 0) return;
    try {
      const { error } = await supabase
        .from("tasa_bcv")
        .insert([{ tasa: numRate, actualizada_en: new Date().toISOString() }]);
      if (error) throw error;
      setCloudStatus("Supabase conectado");
    } catch (err) {
      setCloudStatus(`Local (${err?.code || err?.message || "tasa_bcv"})`);
    }
  }, []);

  const syncClientToCloud = useCallback(async (clientObj) => {
    if (!cloudEnabled || (!clientObj?.name && !clientObj?.cedula)) return;
    try {
      const payload = mapClientToDb(clientObj);
      const { error } = await supabase
        .from("clientes")
        .upsert([payload], { onConflict: "id" });
      if (error) throw error;
      setCloudStatus("Supabase conectado");
    } catch (err) {
      setCloudStatus(`Local (${err?.code || err?.message || "clientes"})`);
    }
  }, []);

  const syncPedidoToCloud = useCallback(async (apptObj) => {
    if (!cloudEnabled || !apptObj?.id) return;
    try {
      const payload = mapPedidoToDb(apptObj);
      const { error } = await supabase
        .from("pedidos")
        .upsert([payload], { onConflict: "id" });
      if (error) throw error;
      setCloudStatus("Supabase conectado");
    } catch (err) {
      setCloudStatus(`Local (${err?.code || err?.message || "pedidos"})`);
    }
  }, []);

  const pullCloudData = useCallback(async () => {
    if (!cloudEnabled) return;
    try {
      const [tasaRes, clientesRes, pedidosRes] = await Promise.all([
        supabase
          .from("tasa_bcv")
          .select("*")
          .order("actualizada_en", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.from("clientes").select("*"),
        supabase.from("pedidos").select("*"),
      ]);

      const err = tasaRes.error || clientesRes.error || pedidosRes.error;
      if (err) {
        setCloudStatus(`Local (${err.code || err.message || "Supabase"})`);
        return;
      }

      const latestRate = Number(
        tasaRes.data?.tasa ?? tasaRes.data?.valor ?? tasaRes.data?.rate ?? 0
      );

      setState((prev) => ({
        ...prev,
        bcvRate: latestRate > 0 ? latestRate : prev.bcvRate,
        clients: Array.isArray(clientesRes.data)
          ? clientesRes.data.map(mapClientFromDb)
          : prev.clients,
        appointments: Array.isArray(pedidosRes.data)
          ? pedidosRes.data.map(mapPedidoFromDb)
          : prev.appointments,
      }));
      if (latestRate > 0) setBcvInput(String(latestRate));
      setCloudStatus("Supabase conectado");
    } catch (err) {
      setCloudStatus(`Local (${err?.code || err?.message || "red"})`);
    }
  }, []);

  useEffect(() => {
    pullCloudData();
  }, [pullCloudData]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onMove = (e) => {
      const info = dragInfoRef.current;
      if (!info) return;
      const x = e.clientX;
      const y = e.clientY;
      info.pivotX = info.pivotX + (x - info.pivotX) * 0.12;
      info.pivotY = info.pivotY + (y - info.pivotY) * 0.12;
      const dx = x - info.pivotX;
      const dy = y - info.pivotY;
      if (Math.hypot(dx, dy) > 8) {
        const angle = Math.atan2(dy, dx);
        if (info.prevAngle !== null) {
          let diff = angle - info.prevAngle;
          if (diff > Math.PI) diff -= Math.PI * 2;
          if (diff < -Math.PI) diff += Math.PI * 2;
          if (diff > 0) info.rightDeg += (diff * 180) / Math.PI;
        }
        info.prevAngle = angle;
      }
      const turnsPct = Math.min(
        100,
        Math.round((info.rightDeg / TARGET_RIGHT_TURNS_DEG) * 100)
      );
      setDragState({ id: info.id, x, y, deg: info.rightDeg, turnsPct });
      if (info.rightDeg >= TARGET_RIGHT_TURNS_DEG) {
        dragInfoRef.current = null;
        setDragState(null);
        setShowSanta(true);
      }
    };
    const onUp = () => {
      dragInfoRef.current = null;
      setDragState(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  const palette = COLOR_PALETTES[state.paletteId] || COLOR_PALETTES.navidad;
  const activeSession =
    state.clientSession && now < state.clientSession.expiresAt
      ? state.clientSession
      : null;

  const toBs = (usd) =>
    (Number(usd || 0) * Number(state.bcvRate || 50)).toFixed(2);

  const daySlots = useMemo(
    () => buildHalfHourSlots(state.scheduleConfig),
    [state.scheduleConfig]
  );

  const handleLoginByCedula = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    const cleanCedula = normalizeCedula(authForm.cedula);
    if (cleanCedula.length < 4) {
      setAuthNotice("Ingresa tu cédula para continuar.");
      return;
    }
    setAuthLoading(true);
    setAuthNotice("Consultando cédula...");
    try {
      let found = null;
      if (cloudEnabled) {
        const { data } = await supabase
          .from("clientes")
          .select("*")
          .eq("cedula", cleanCedula)
          .maybeSingle();
        if (data) found = mapClientFromDb(data);
      }
      if (!found) {
        found = (state.clients || []).find(
          (c) => normalizeCedula(c.cedula) === cleanCedula
        );
      }
      if (found && found.name) {
        setState((prev) => ({
          ...prev,
          clientSession: {
            id: found.id,
            cedula: cleanCedula,
            name: found.name,
            phone: found.phone || "",
            email: found.email || "",
            expiresAt: Date.now() + SESSION_DURATION_MS,
          },
        }));
        setAuthNotice("");
        setNavTab("inicio");
      } else {
        setAuthForm((prev) => ({ ...prev, cedula: cleanCedula, needsRegistration: true }));
        setAuthNotice("Cédula nueva: completa nombre, teléfono y correo para registrarte.");
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = (e) => {
    if (e?.preventDefault) e.preventDefault();
    const cleanCedula = normalizeCedula(authForm.cedula);
    const name = authForm.name.trim();
    const phone = authForm.phone.trim();
    const email = authForm.email.trim();
    if (
      cleanCedula.length < 4 ||
      !name ||
      normalizePhoneDigits(phone).length < 7 ||
      !isValidEmail(email)
    ) {
      setAuthNotice("Completa cédula, nombre, teléfono y correo válido.");
      return;
    }
    const newClient = {
      id: `tcli_${cleanCedula.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
      cedula: cleanCedula,
      name,
      phone,
      email,
      totalSpentUSD: 0,
      visits: [],
    };
    setState((prev) => ({
      ...prev,
      clients: [...(prev.clients || []), newClient],
      clientSession: {
        ...newClient,
        expiresAt: Date.now() + SESSION_DURATION_MS,
      },
      activityHistory: appendLog(prev, "Clientes", `Registro: ${name} (${cleanCedula})`),
    }));
    syncClientToCloud(newClient);
    setNavTab("inicio");
  };

  const confirmedUSD = useMemo(
    () =>
      (state.appointments || [])
        .filter((a) => a.status === "completada")
        .reduce((s, a) => s + Number(a.priceUSD || 0), 0),
    [state.appointments]
  );

  const todayKey = getDayKey(now);
  const commissionDueUSD =
    confirmedUSD * (Number(state.commissionRatePercent ?? 1) / 100);
  const isTodayCommissionSettled =
    commissionDueUSD <= 0.0001 ||
    Boolean(state.settledCommissionDays?.[todayKey]);

  const selectedService =
    (state.services || []).find((s) => s.id === booking.serviceId) ||
    INITIAL_SERVICES[0];

  return (
    <div
      className="min-h-screen pb-28 text-zinc-100 bg-cover bg-center"
      style={{
        backgroundColor: palette.bgBase,
        backgroundImage: `linear-gradient(to bottom, rgba(10,14,12,0.82), rgba(5,9,8,0.96)), url(${
          state.bgImage || DEFAULT_BG
        })`,
      }}
    >
      {palette.id === "navidad" &&
        state.snowEnabled &&
        SNOWFLAKES.map((flake) => (
          <span
            key={flake.id}
            onPointerDown={(e) => {
              dragInfoRef.current = {
                id: flake.id,
                pivotX: e.clientX + 24,
                pivotY: e.clientY,
                prevAngle: Math.atan2(0, -24),
                rightDeg: 0,
              };
            }}
            style={{
              left: flake.left,
              fontSize: flake.size,
              animation: `snowFallBg ${flake.duration} linear ${flake.delay} infinite`,
            }}
            className="fixed top-[-6vh] z-10 text-white/75 select-none cursor-grab"
          >
            ❄
          </span>
        ))}

      <style>{`
        @keyframes snowFallBg {
          0% { transform: translateY(-6vh); opacity: 0; }
          15% { opacity: 0.75; }
          85% { opacity: 0.75; }
          100% { transform: translateY(105vh); opacity: 0; }
        }
      `}</style>

      {dragState && (
        <div
          style={{ left: dragState.x, top: dragState.y }}
          className="fixed z-40 pointer-events-none px-2 py-1 rounded-full bg-black/85 text-[10px] text-amber-200 border border-amber-300/40"
        >
          {dragState.turnsPct}% ↻
        </div>
      )}

      {showSanta && (
        <div
          onClick={() => setShowSanta(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="max-w-xs w-full rounded-3xl border border-amber-300/50 bg-zinc-900 p-6 text-center space-y-3">
            <h2 className="text-2xl font-serif text-amber-300">
              ¡Feliz Navidad! 🎄🎅
            </h2>
            <p className="text-sm font-bold text-white">De parte de Teriflor</p>
            <button
              type="button"
              onClick={() => setShowSanta(false)}
              className={`w-full py-3 rounded-full text-xs font-extrabold ${palette.primaryBtn}`}
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-white/15 bg-black/60 backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-extrabold tracking-wider text-white">
              TERIFLOR 🎄
            </p>
            <p className="text-[11px] text-zinc-300">
              {activeSession ? `${activeSession.name} • ` : ""}BCV Bs.{" "}
              {Number(state.bcvRate || 50).toFixed(2)} • {cloudStatus}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode("cliente")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
                mode === "cliente" ? palette.activePill : palette.secondaryPillBtn
              }`}
            >
              Cliente
            </button>
            <button
              type="button"
              onClick={() => setMode("admin")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
                mode === "admin" ? palette.activePill : palette.secondaryPillBtn
              }`}
            >
              Admin
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-20 max-w-3xl mx-auto px-4 pt-5 space-y-4">
        {mode === "admin" ? (
          !adminUnlocked ? (
            <section className="rounded-3xl border border-white/20 bg-white/[0.06] backdrop-blur-xl p-6 max-w-xs mx-auto text-center space-y-4">
              <h2 className="text-xl font-serif text-white">Panel Admin</h2>
              <p className="text-xs text-zinc-300">PIN inicial: {DEFAULT_PIN}</p>
              <input
                type="password"
                maxLength={4}
                placeholder="PIN (4 dígitos)"
                value={pinInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setPinInput(val);
                  if (val.length === 4) {
                    if (val === (state.adminPin || DEFAULT_PIN)) {
                      setAdminUnlocked(true);
                      setPinInput("");
                      pullCloudData();
                    } else {
                      setPinError("PIN incorrecto");
                      setPinInput("");
                    }
                  }
                }}
                className="w-full px-4 py-2.5 rounded-full bg-black/50 border border-white/20 text-center tracking-widest"
              />
              {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
            </section>
          ) : (
            <section className="space-y-4 text-xs">
              <div className="flex gap-2 overflow-x-auto pb-1">
                {["resumen", "agenda", "clientes", "configuracion"].map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setAdminTab(tab)}
                    className={`px-4 py-2 rounded-full font-bold uppercase ${
                      adminTab === tab ? palette.activePill : palette.secondaryPillBtn
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {adminTab === "resumen" && (
                <div className="rounded-3xl border border-white/20 bg-white/[0.06] p-5 space-y-2">
                  <p className="font-bold text-sm">
                    Confirmado: ${confirmedUSD.toFixed(2)} (Bs. {toBs(confirmedUSD)})
                  </p>
                  <p className="text-zinc-300">
                    Clientes: {(state.clients || []).length} • Pedidos:{" "}
                    {(state.appointments || []).length}
                  </p>
                  <button
                    type="button"
                    onClick={pullCloudData}
                    className={`px-4 py-2 rounded-full font-bold ${palette.primaryBtn}`}
                  >
                    Sincronizar Supabase
                  </button>
                </div>
              )}

              {adminTab === "agenda" && (
                <div className="space-y-2">
                  {(state.appointments || []).length === 0 ? (
                    <div className="rounded-3xl border border-white/20 bg-white/[0.06] p-5 text-zinc-400">
                      Sin pedidos registrados aún.
                    </div>
                  ) : (
                    (state.appointments || []).map((a) => (
                      <div
                        key={a.id}
                        className="rounded-2xl border border-white/20 bg-white/[0.06] p-4 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-bold text-white">
                            {a.clientName} — {a.serviceName} (${a.priceUSD})
                          </p>
                          <p className="text-zinc-300">
                            {a.date} {a.time} • Ref: {a.reference} • {a.status}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!isTodayCommissionSettled}
                          onClick={() => {
                            const updated = { ...a, status: "completada" };
                            setState((prev) => ({
                              ...prev,
                              appointments: (prev.appointments || []).map((x) =>
                                x.id === a.id ? updated : x
                              ),
                            }));
                            syncPedidoToCloud(updated);
                          }}
                          className={`px-3.5 py-1.5 rounded-full font-bold ${palette.primaryBtn}`}
                        >
                          Confirmar
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {adminTab === "clientes" && (
                <div className="space-y-2">
                  {(state.clients || []).map((c, idx) => (
                    <div
                      key={c.id || idx}
                      className="rounded-2xl border border-white/20 bg-white/[0.06] p-3.5"
                    >
                      <p className="font-bold text-white">
                        #{idx + 1} {c.name} {c.cedula ? `• CI ${c.cedula}` : ""}
                      </p>
                      <p className="text-zinc-300">
                        {c.phone || ""} {c.email ? `• ${c.email}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {adminTab === "configuracion" && (
                <div className="rounded-3xl border border-white/20 bg-white/[0.06] p-5 space-y-3">
                  <label className="block text-zinc-300">Tasa BCV</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.01"
                      value={bcvInput}
                      onChange={(e) => setBcvInput(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/20"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = parseFloat(bcvInput);
                        if (!isNaN(val) && val > 0) {
                          setState((prev) => ({ ...prev, bcvRate: val }));
                          syncTasaBcvToCloud(val);
                        }
                      }}
                      className={`px-4 py-2 rounded-full font-bold ${palette.primaryBtn}`}
                    >
                      Guardar BCV
                    </button>
                  </div>
                </div>
              )}
            </section>
          )
        ) : (
          <>
            {navTab === "entrada" && (
              <section className="rounded-3xl border border-white/20 bg-white/[0.06] backdrop-blur-xl p-6 max-w-md mx-auto space-y-4 text-xs">
                <h2 className="text-2xl font-serif text-white">Teriflor 🎄</h2>
                <form onSubmit={handleLoginByCedula} className="space-y-2.5">
                  <input
                    type="text"
                    placeholder="Cédula (ej. V-12345678)"
                    value={authForm.cedula}
                    onChange={(e) =>
                      setAuthForm({ ...authForm, cedula: e.target.value })
                    }
                    className="w-full px-4 py-3 rounded-full bg-black/50 border border-white/20"
                  />
                  <button
                    type="submit"
                    disabled={authLoading}
                    className={`w-full py-3 rounded-full font-extrabold ${palette.primaryBtn}`}
                  >
                    {authLoading ? "Buscando..." : "Entrar con Cédula →"}
                  </button>
                </form>

                {authForm.needsRegistration && (
                  <form onSubmit={handleRegister} className="space-y-2 pt-2 border-t border-white/15">
                    <input
                      type="text"
                      placeholder="Nombre y apellido"
                      value={authForm.name}
                      onChange={(e) =>
                        setAuthForm({ ...authForm, name: e.target.value })
                      }
                      className="w-full px-4 py-2.5 rounded-2xl bg-black/50 border border-white/20"
                    />
                    <input
                      type="tel"
                      placeholder="Teléfono"
                      value={authForm.phone}
                      onChange={(e) =>
                        setAuthForm({ ...authForm, phone: e.target.value })
                      }
                      className="w-full px-4 py-2.5 rounded-2xl bg-black/50 border border-white/20"
                    />
                    <input
                      type="email"
                      placeholder="Correo electrónico"
                      value={authForm.email}
                      onChange={(e) =>
                        setAuthForm({ ...authForm, email: e.target.value })
                      }
                      className="w-full px-4 py-2.5 rounded-2xl bg-black/50 border border-white/20"
                    />
                    <button
                      type="submit"
                      className={`w-full py-3 rounded-full font-extrabold ${palette.primaryBtn}`}
                    >
                      Registrarme y Entrar
                    </button>
                  </form>
                )}

                {authNotice && <p className={palette.accentText}>{authNotice}</p>}
              </section>
            )}

            {navTab === "inicio" && (
              <div className="grid grid-cols-2 gap-3">
                {[
                  ["citas", "📅", "Pedidos"],
                  ["servicios_promo", "💐", "Arreglos"],
                  ["productos", "🎁", "Detalles"],
                  ["perfil", "👤", "Perfil"],
                ].map(([tab, icon, label]) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setNavTab(tab)}
                    className="rounded-3xl border border-white/20 bg-white/[0.06] p-6 flex flex-col items-center gap-2 hover:border-amber-300/60"
                  >
                    <span className="text-3xl">{icon}</span>
                    <span className="font-bold text-sm">{label}</span>
                  </button>
                ))}
              </div>
            )}

            {navTab === "servicios_promo" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {(state.services || []).map((s) => (
                  <div
                    key={s.id}
                    className="rounded-3xl border border-white/20 bg-white/[0.06] overflow-hidden"
                  >
                    {s.img && (
                      <img
                        src={s.img}
                        alt={s.name}
                        className="h-36 w-full object-cover"
                      />
                    )}
                    <div className="p-4 space-y-2">
                      <p className="font-bold text-sm text-white">{s.name}</p>
                      <p className="text-zinc-300">{s.desc}</p>
                      <div className="flex items-center justify-between pt-1">
                        <span className={`font-bold ${palette.accentText}`}>
                          ${s.priceUSD} • Bs. {toBs(s.priceUSD)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setBooking((prev) => ({ ...prev, serviceId: s.id }));
                            setNavTab("citas");
                          }}
                          className={`px-3.5 py-1.5 rounded-full font-bold ${palette.primaryBtn}`}
                        >
                          Pedir
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {navTab === "citas" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!activeSession) {
                    setBookingMsg("Primero ingresa con tu cédula en Entrada.");
                    return;
                  }
                  if (!booking.reference.trim()) {
                    setBookingMsg("Ingresa el número de referencia.");
                    return;
                  }
                  const newAppt = {
                    id: "tapt_" + Date.now(),
                    clientName: activeSession.name,
                    phone: activeSession.phone,
                    email: activeSession.email,
                    serviceId: selectedService.id,
                    serviceName: selectedService.name,
                    priceUSD: selectedService.priceUSD,
                    date: selectedDateStr,
                    time: booking.time,
                    paymentChannel: booking.paymentChannel,
                    reference: booking.reference.trim(),
                    cedula: normalizeCedula(booking.cedula || activeSession.cedula),
                    status: "por_confirmar",
                    createdAt: new Date().toISOString(),
                  };
                  setState((prev) => ({
                    ...prev,
                    appointments: [newAppt, ...(prev.appointments || [])],
                  }));
                  syncPedidoToCloud(newAppt);
                  const cleanPhone = String(
                    state.barberWhatsapp || "584120000000"
                  ).replace(/\D/g, "");
                  setLastWhatsappUrl(
                    `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                      `Pedido Teriflor: ${selectedService.name} ($${selectedService.priceUSD}) • Ref: ${newAppt.reference} • ${selectedDateStr} ${booking.time}`
                    )}`
                  );
                  setBookingMsg("Pedido registrado como 'Por confirmar'.");
                  setBooking((prev) => ({ ...prev, reference: "" }));
                }}
                className="rounded-3xl border border-white/20 bg-white/[0.06] p-5 space-y-3 text-xs"
              >
                <h2 className="text-xl font-serif text-white">Agendar pedido</h2>
                <select
                  value={booking.serviceId}
                  onChange={(e) =>
                    setBooking({ ...booking, serviceId: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-black/50 border border-white/20"
                >
                  {(state.services || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — ${s.priceUSD} (Bs. {toBs(s.priceUSD)})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={selectedDay}
                    onChange={(e) =>
                      setSelectedDay(Number(e.target.value) || 1)
                    }
                    className="px-3.5 py-2.5 rounded-2xl bg-black/50 border border-white/20"
                  />
                  <select
                    value={booking.time}
                    onChange={(e) =>
                      setBooking({ ...booking, time: e.target.value })
                    }
                    className="px-3.5 py-2.5 rounded-2xl bg-black/50 border border-white/20"
                  >
                    {daySlots.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-zinc-300">
                  Pago a {state.storeBank?.bankName} •{" "}
                  {state.storeBank?.accountOrPhone} • {state.storeBank?.idNumber}
                </p>
                <input
                  type="text"
                  placeholder="Número de referencia"
                  value={booking.reference}
                  onChange={(e) =>
                    setBooking({ ...booking, reference: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-black/50 border border-white/20"
                />
                <button
                  type="submit"
                  className={`w-full py-3 rounded-full font-extrabold ${palette.primaryBtn}`}
                >
                  Registrar Pago
                </button>
                {bookingMsg && (
                  <p className="text-emerald-300 font-semibold">{bookingMsg}</p>
                )}
                {lastWhatsappUrl && (
                  <a
                    href={lastWhatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block px-4 py-2 rounded-full bg-emerald-400 text-zinc-950 font-bold"
                  >
                    Avisar por WhatsApp
                  </a>
                )}
              </form>
            )}

            {navTab === "productos" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {(state.products || []).map((p) => (
                  <div
                    key={p.id}
                    className="rounded-3xl border border-white/20 bg-white/[0.06] p-4 space-y-1.5"
                  >
                    <p className="font-bold text-sm text-white">{p.name}</p>
                    <p className="text-zinc-300">{p.desc}</p>
                    <p className={`font-bold ${palette.accentText}`}>
                      ${p.priceUSD} • Bs. {toBs(p.priceUSD)}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {navTab === "perfil" && (
              <section className="rounded-3xl border border-white/20 bg-white/[0.06] p-5 space-y-3 text-xs">
                <h2 className="text-xl font-serif text-white">Perfil</h2>
                {activeSession ? (
                  <>
                    <p className="font-bold">{activeSession.name}</p>
                    <p className="text-zinc-300">
                      CI: {activeSession.cedula} • {activeSession.phone} •{" "}
                      {activeSession.email}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setState((prev) => ({ ...prev, clientSession: null }));
                        setNavTab("entrada");
                      }}
                      className={`px-4 py-2 rounded-full font-bold ${palette.secondaryPillBtn}`}
                    >
                      Cerrar sesión
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setNavTab("entrada")}
                    className={`px-4 py-2 rounded-full font-bold ${palette.primaryBtn}`}
                  >
                    Ir a ingresar con cédula
                  </button>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {mode === "cliente" && navTab !== "entrada" && (
        <nav className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[94%] max-w-md rounded-full border border-white/25 bg-black/75 backdrop-blur-xl px-2 py-1.5 grid grid-cols-4 text-center text-[10px] font-semibold">
          <button
            type="button"
            onClick={() => setNavTab("inicio")}
            className="py-1.5"
          >
            🏠 Inicio
          </button>
          <button
            type="button"
            onClick={() => setNavTab("servicios_promo")}
            className="py-1.5"
          >
            💐 Arreglos
          </button>
          <button
            type="button"
            onClick={() => setNavTab("citas")}
            className="py-1.5"
          >
            📅 Pedidos
          </button>
          <button
            type="button"
            onClick={() => setNavTab("perfil")}
            className="py-1.5"
          >
            👤 Perfil
          </button>
        </nav>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TeriflorAppInner />
    </ErrorBoundary>
  );
}

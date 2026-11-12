import { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { B } from '../theme.js';
import { PageHeader, KPICard, Card, SearchInput, FilterChips, DataTable, StatusBadge } from '../components/ui.jsx';
import { EditRetailerModal, ViewRetailerModal, RetailerStatementModal, ConfirmModal } from '../components/modals.jsx';
import api from '../api/axios.js';

export function RetailersPage({ showModal }) {
    const [search, setSearch] = useState("");
    const [retailers, setRetailers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filterStatus, setFilterStatus] = useState("All");
    const [editRetailer, setEditRetailer] = useState(null);
    const [viewRetailer, setViewRetailer] = useState(null);
    const [statementRetailer, setStatementRetailer] = useState(null);
    const [retailerToDelete, setRetailerToDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const socketRef = useRef(null);

    const fetchRetailers = async () => {
        try {
            setLoading(true);
            const res = await api.get('/retailers');
            setRetailers(res.data || []);
        } catch (err) {
            console.error("Failed to fetch retailers", err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchRetailers();
        const handleUpdate = () => fetchRetailers();
        window.addEventListener('retailers-updated', handleUpdate);

        // Real-time WebSocket connection to auto-update when a new retailer registers or updates profile
        const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
        const token = localStorage.getItem('auth_token');
        if (token) {
            const socket = io(API_URL, {
                auth: { token },
                transports: ['websocket', 'polling']
            });
            socketRef.current = socket;

            socket.on('retailers:new', () => {
                fetchRetailers();
            });

            socket.on('retailers-updated', () => {
                fetchRetailers();
            });

            socket.on('dashboard:refresh-kpis', () => {
                fetchRetailers();
            });
        }

        // Safety fallback polling every 30 seconds
        const pollInterval = setInterval(() => {
            fetchRetailers();
        }, 30000);

        return () => {
            window.removeEventListener('retailers-updated', handleUpdate);
            clearInterval(pollInterval);
            if (socketRef.current) {
                socketRef.current.disconnect();
            }
        };
    }, []);

    const handleDelete = async () => {
        if (!retailerToDelete) return;
        try {
            setDeleting(true);
            await api.delete(`/retailers/${retailerToDelete._id}`);
            setRetailers(prev => prev.filter(r => r._id !== retailerToDelete._id));
            window.dispatchEvent(new Event('retailers-updated'));
            setRetailerToDelete(null);
        } catch (err) {
            console.error("Failed to delete retailer", err);
            alert(err.response?.data?.message || "Failed to delete retailer");
        } finally {
            setDeleting(false);
        }
    };

    const statusOptions = ["All", "Active", "Inactive", "Suspended"];

    const filtered = retailers.filter(r => {
        const query = search.toLowerCase();
        const matchesSearch =
            r.name.toLowerCase().includes(query) ||
            (r.city && r.city.toLowerCase().includes(query)) ||
            (r.drugLicense && r.drugLicense.toLowerCase().includes(query)) ||
            (r.status && r.status.toLowerCase().includes(query));

        if (!matchesSearch) return false;
        if (filterStatus === "Active") return r.status === "Active";
        if (filterStatus === "Inactive") return r.status && r.status !== "Active" && r.status !== "Suspended";
        if (filterStatus === "Suspended") return r.status === "Suspended";
        return true;
    });

    const formatCurrency = (val) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val || 0);
    const formatDate = (dateStr) => {
        if (!dateStr) return "N/A";
        const d = new Date(dateStr);
        return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
    };

    const activeCount = retailers.filter(r => r.status === 'Active').length;
    const totalOutstanding = retailers.reduce((sum, r) => sum + (r.outstandingBalance || 0), 0);
    
    // License expiring in 60 days
    const now = new Date();
    const in60Days = new Date();
    in60Days.setDate(now.getDate() + 60);
    const expiringCount = retailers.filter(r => r.licenseExpiry && new Date(r.licenseExpiry) <= in60Days && new Date(r.licenseExpiry) >= now).length;
    
    // Credit hold
    const creditHoldCount = retailers.filter(r => r.status === 'Suspended').length;

    return (
        <div>
            <PageHeader title="Retailer management" subtitle="KYC · credit limits · Drug License tracking · 400+ partners" action="Add retailer" onAction={showModal} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10, marginBottom: 14 }}>
                <KPICard icon="ti-building-store" label="Active retailers" value={activeCount.toString()} sub={`${retailers.length} total`} accent={B.navy} />
                <KPICard icon="ti-currency-rupee" label="Total outstanding" value={formatCurrency(totalOutstanding)} sub="All accounts" accent={B.red} subColor={B.red} />
                <KPICard icon="ti-file-alert" label="License expiring" value={expiringCount.toString()} sub="Within 60 days" accent={B.amber} subColor={B.amber} />
                <KPICard icon="ti-ban" label="Credit hold" value={creditHoldCount.toString()} sub="Orders blocked" accent={B.red} subColor={B.red} />
            </div>
            <Card>
                <div style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                        <SearchInput value={search} onChange={setSearch} placeholder="Search by name, city, or status…" />
                        <FilterChips options={statusOptions} active={filterStatus} onChange={setFilterStatus} />
                    </div>
                    <button style={{ padding: "6px 12px", border: `1px solid ${B.border}`, borderRadius: 8, background: B.white, fontSize: 11, color: B.textSecondary, cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 5 }}>
                        <i className="ti ti-download" style={{ fontSize: 12 }} aria-hidden="true" /> Export
                    </button>
                </div>
                <DataTable
                    headers={["ID", "Retailer", "City", "Drug License", "Lic. expiry", "Outstanding", "Credit limit", "Tier", "Status", "Actions"]}
                    rows={filtered.map((r, i) => {
                        const isExpiring = r.licenseExpiry && new Date(r.licenseExpiry) <= in60Days && new Date(r.licenseExpiry) >= now;
                        const formattedExpiry = formatDate(r.licenseExpiry);
                        const isOutstandingZero = (r.outstandingBalance || 0) === 0;
                        const displayStatus = r.status === 'Suspended' ? 'Credit Hold' : (r.status || 'Active');
                        const isExpired = r.licenseExpiry && new Date(r.licenseExpiry) < now;

                        return (
                        <tr key={r._id || i} style={{ borderBottom: `1px solid ${B.border}`, background: i % 2 === 0 ? B.white : B.surface }}>
                            <td style={{ padding: "9px 10px", color: B.textMuted, fontSize: 11 }}>{r._id ? r._id.substring(r._id.length - 6).toUpperCase() : `RET-${i}`}</td>
                            <td style={{ padding: "9px 10px", fontWeight: 500 }}>{r.name}</td>
                            <td style={{ padding: "9px 10px", color: B.textSecondary }}>{r.city}</td>
                            <td style={{ padding: "9px 10px", fontFamily: "monospace", fontSize: 11, color: B.textSecondary }}>{r.drugLicense || "—"}</td>
                            <td style={{ padding: "9px 10px", color: isExpired || isExpiring ? B.red : B.textSecondary }}>{formattedExpiry}</td>
                            <td style={{ padding: "9px 10px", fontWeight: 500, color: isOutstandingZero ? B.green : B.textPrimary }}>{formatCurrency(r.outstandingBalance)}</td>
                            <td style={{ padding: "9px 10px", color: B.textSecondary }}>{formatCurrency(r.creditLimit)}</td>
                            <td style={{ padding: "9px 10px" }}><StatusBadge status={r.tier || "Standard"} /></td>
                            <td style={{ padding: "9px 10px" }}><StatusBadge status={displayStatus} /></td>
                            <td style={{ padding: "9px 10px" }}>
                                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                    <i className="ti ti-eye" style={{ fontSize: 15, color: B.navyMid, cursor: "pointer" }} aria-label="View" title="View details" onClick={() => setViewRetailer(r)} />
                                    <i className="ti-file-text" style={{ fontSize: 15, color: B.textSecondary, cursor: "pointer" }} aria-label="Statement" title="Account statement" onClick={() => setStatementRetailer(r)} />
                                    <i className="ti ti-edit" style={{ fontSize: 15, color: B.textSecondary, cursor: "pointer" }} aria-label="Edit" title="Edit retailer" onClick={() => setEditRetailer(r)} />
                                    <i 
                                        className="ti ti-trash" 
                                        style={{ fontSize: 15, color: B.red, cursor: "pointer" }} 
                                        aria-label="Delete" 
                                        title={r.status && r.status !== 'Active' ? `Delete inactive retailer (${r.name})` : `Delete retailer (${r.name})`} 
                                        onClick={() => setRetailerToDelete(r)} 
                                    />
                                </div>
                            </td>
                        </tr>
                    )})}
                />
            </Card>
            {editRetailer && <EditRetailerModal retailerData={editRetailer} onClose={() => setEditRetailer(null)} onDelete={(r) => setRetailerToDelete(r)} />}
            {viewRetailer && <ViewRetailerModal retailerData={viewRetailer} onClose={() => setViewRetailer(null)} />}
            {statementRetailer && <RetailerStatementModal retailerData={statementRetailer} onClose={() => setStatementRetailer(null)} />}
            {retailerToDelete && (
                <ConfirmModal 
                    title="Delete Retailer"
                    message={`Are you sure you want to permanently delete retailer "${retailerToDelete.name}"${retailerToDelete.city ? ` (${retailerToDelete.city})` : ''}? This action cannot be undone.`}
                    confirmText={deleting ? "Deleting..." : "Delete Retailer"}
                    confirmColor={B.red}
                    onConfirm={handleDelete}
                    onCancel={() => setRetailerToDelete(null)}
                />
            )}
        </div>
    );
}

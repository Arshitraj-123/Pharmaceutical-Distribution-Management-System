import { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { B } from '../theme.js';
import { PageHeader, KPICard, Card, SearchInput, FilterChips, DataTable, StatusBadge } from '../components/ui.jsx';
import { EditStockModal, ViewStockModal, NewProductModal, EditProductModal, ViewProductModal, ConfirmModal } from '../components/modals.jsx';
import { CATEGORIES_LIST } from '../utils/gst.js';
import api from '../api/axios';

function getCategoryLabel(slugOrName) {
    if (!slugOrName) return 'General';
    const norm = String(slugOrName).toLowerCase().trim().replace(/\s+/g, '-');
    const match = CATEGORIES_LIST.find(
        c => c.slug === slugOrName || c.slug === norm || c.name.toLowerCase() === String(slugOrName).toLowerCase().trim()
    );
    return match ? match.name : slugOrName;
}

export function InventoryPage({ showModal, defaultTab = "products" }) {
    const [activeTab, setActiveTab] = useState(defaultTab);
    const [inventory, setInventory] = useState([]);
    const [allProducts, setAllProducts] = useState([]);
    const [newProducts, setNewProducts] = useState([]);
    const [newProdIndex, setNewProdIndex] = useState(0);
    const [isSlidePaused, setIsSlidePaused] = useState(false);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const [schedFilter, setSchedFilter] = useState("All");
    const [categoryFilter, setCategoryFilter] = useState("All");
    const [viewBatch, setViewBatch] = useState(null);
    const [editBatch, setEditBatch] = useState(null);
    const [showNewProductModal, setShowNewProductModal] = useState(false);
    const [viewProduct, setViewProduct] = useState(null);
    const [editProduct, setEditProduct] = useState(null);
    const [productToDelete, setProductToDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const socketRef = useRef(null);
    const scheds = ["All", "OTC", "H", "H1", "X"];

    useEffect(() => {
        setActiveTab(defaultTab);
    }, [defaultTab]);

    const fetchInventory = async () => {
        try {
            setLoading(true);
            const [batchRes, prodRes] = await Promise.all([
                api.get('/inventory/batches'),
                api.get('/products')
            ]);
            setInventory(batchRes.data.batches || []);

            const allProds = prodRes.data?.products || [];
            setAllProducts(allProds);
            const newlyAdded = allProds.filter(p => p.isNewLaunch);
            setNewProducts(newlyAdded.length > 0 ? newlyAdded : allProds.slice(0, 4));
        } catch (err) {
            console.error('Failed to fetch inventory:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchInventory();
        const handleUpdate = () => fetchInventory();
        window.addEventListener('inventory-updated', handleUpdate);
        window.addEventListener('products-updated', handleUpdate);

        const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
        const token = localStorage.getItem('auth_token');
        if (token) {
            const socket = io(API_URL, {
                auth: { token },
                transports: ['websocket', 'polling']
            });
            socketRef.current = socket;

            socket.on('product:new', handleUpdate);
            socket.on('product:updated', handleUpdate);
            socket.on('product:deleted', handleUpdate);
            socket.on('inventory:updated', handleUpdate);
        }

        return () => {
            window.removeEventListener('inventory-updated', handleUpdate);
            window.removeEventListener('products-updated', handleUpdate);
            if (socketRef.current) {
                socketRef.current.disconnect();
            }
        };
    }, []);

    // Automatic slide banner advance for newly added products (every 5 seconds)
    useEffect(() => {
        if (newProducts.length <= 1 || isSlidePaused) return;
        const interval = setInterval(() => {
            setNewProdIndex(prev => (prev + 1) % newProducts.length);
        }, 5000);
        return () => clearInterval(interval);
    }, [newProducts.length, isSlidePaused]);

    // Map stock totals & batches per productId
    const stockByProduct = {};
    const batchesByProduct = {};
    inventory.forEach(item => {
        const pid = item.productId?._id || item.productId;
        if (!pid) return;
        stockByProduct[pid] = (stockByProduct[pid] || 0) + (item.qtyAvailable || 0);
        if (!batchesByProduct[pid]) batchesByProduct[pid] = [];
        batchesByProduct[pid].push(item);
    });

    const mappedInventory = inventory.map(item => {
        const product = item.productId || {};
        const company = product.companyId || {};

        const expDate = new Date(item.expiryDate);
        const today = new Date();
        const diffDays = Math.ceil((expDate - today) / (1000 * 60 * 60 * 24));

        let status = "Active";
        if (diffDays < 0) status = "Expired";
        else if (diffDays <= 30) status = "Expiring";

        return {
            _id: item._id,
            id: product.sku || 'N/A',
            name: product.tradeName || 'Unknown',
            company: company.name || 'Unknown',
            batch: item.batchNo,
            stock: item.qtyAvailable,
            expiry: expDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
            daysToExpiry: diffDays,
            schedule: product.schedule || 'OTC',
            status: status,
            rack: item.rackLocation || 'N/A',
            ptr: item.costPrice || product.ptr || 0
        };
    });

    const filteredBatches = mappedInventory.filter(p =>
        (schedFilter === "All" || p.schedule === schedFilter) &&
        (p.name.toLowerCase().includes(search.toLowerCase()) || p.company.toLowerCase().includes(search.toLowerCase()) || p.batch.toLowerCase().includes(search.toLowerCase()) || p.id.toLowerCase().includes(search.toLowerCase()))
    );

    const filteredProducts = allProducts.filter(p => {
        const q = search.toLowerCase();
        const companyName = (p.companyId?.name || '').toLowerCase();
        const catLabel = getCategoryLabel(p.category).toLowerCase();
        const matchesSearch = !q ||
            (p.tradeName || '').toLowerCase().includes(q) ||
            (p.genericName || '').toLowerCase().includes(q) ||
            (p.sku || '').toLowerCase().includes(q) ||
            companyName.includes(q) ||
            catLabel.includes(q);
        const matchesSched = schedFilter === "All" || (p.schedule || 'OTC') === schedFilter;
        const normProdCat = String(p.category || '').toLowerCase().trim().replace(/\s+/g, '-');
        const matchesCat = categoryFilter === "All" || p.category === categoryFilter || normProdCat === categoryFilter;
        return matchesSearch && matchesSched && matchesCat;
    });

    const expiring30 = mappedInventory.filter(p => p.daysToExpiry >= 0 && p.daysToExpiry <= 30).length;
    const expiring60 = mappedInventory.filter(p => p.daysToExpiry > 30 && p.daysToExpiry <= 60).length;

    const currentNew = newProducts[newProdIndex] || newProducts[0];
    const newMargin = currentNew && currentNew.mrp > 0 && currentNew.ptr > 0
        ? (((currentNew.mrp - currentNew.ptr) / currentNew.mrp) * 100).toFixed(1)
        : null;
    const currentNewBatches = currentNew ? (batchesByProduct[currentNew._id] || []) : [];
    const currentNewUnits = currentNewBatches.reduce((acc, b) => acc + (b.qtyAvailable || 0), 0);

    const handleDeleteProduct = async () => {
        if (!productToDelete) return;
        try {
            setDeleting(true);
            await api.delete(`/products/${productToDelete._id}`);
            setAllProducts(prev => prev.filter(p => p._id !== productToDelete._id));
            setInventory(prev => prev.filter(b => (b.productId?._id || b.productId) !== productToDelete._id));
            window.dispatchEvent(new Event('inventory-updated'));
            window.dispatchEvent(new Event('products-updated'));
            setProductToDelete(null);
        } catch (err) {
            console.error('Failed to delete product:', err);
            alert(err.response?.data?.message || 'Failed to delete product');
        } finally {
            setDeleting(false);
        }
    };

    return (
        <div>
            <PageHeader
                title={activeTab === "products" ? "Products & Catalog" : "Inventory"}
                subtitle={activeTab === "products"
                    ? "Master product catalog · View, add, edit & delete products synced with Website"
                    : "Batch-level stock · FEFO allocation · expiry tracking"}
                action="Add stock / GRN"
                onAction={showModal}
                extraActions={
                    <button
                        onClick={() => setShowNewProductModal(true)}
                        style={{
                            background: "#059669",
                            color: B.white,
                            border: "none",
                            borderRadius: 8,
                            padding: "8px 14px",
                            fontSize: 12,
                            fontWeight: 500,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            fontFamily: "inherit"
                        }}
                    >
                        <i className="ti ti-box" style={{ fontSize: 13 }} /> Add New Product
                    </button>
                }
            />

            {/* NEWLY ADDED PRODUCTS SLIDE BANNER */}
            {newProducts.length > 0 && currentNew && (
                <div
                    onMouseEnter={() => setIsSlidePaused(true)}
                    onMouseLeave={() => setIsSlidePaused(false)}
                    style={{
                        background: "linear-gradient(135deg, #022c22 0%, #064e3b 50%, #065f46 100%)",
                        color: B.white,
                        borderRadius: 12,
                        padding: "16px 20px",
                        marginBottom: 16,
                        boxShadow: "0 6px 24px rgba(6, 78, 59, 0.22)",
                        border: "1px solid rgba(52, 211, 153, 0.35)",
                        position: "relative",
                        overflow: "hidden"
                    }}
                >
                    {/* Background Glow */}
                    <div style={{ position: "absolute", top: -40, right: -40, width: 180, height: 180, background: "rgba(52, 211, 153, 0.18)", borderRadius: "50%", filter: "blur(40px)", pointerEvents: "none" }} />
                    <div style={{ position: "absolute", bottom: -40, left: "20%", width: 140, height: 140, background: "rgba(16, 185, 129, 0.12)", borderRadius: "50%", filter: "blur(30px)", pointerEvents: "none" }} />

                    {/* Banner Header */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8, position: "relative", zIndex: 2 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(16, 185, 129, 0.28)", border: "1px solid rgba(52, 211, 153, 0.5)", borderRadius: 20, padding: "3px 12px", fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "#A7F3D0" }}>
                                <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#34D399", display: "inline-block", boxShadow: "0 0 10px #34D399" }} />
                                ✨ {newProducts.length > 1 ? "Newly Added Products" : "Newly Added Product"}
                            </span>
                            <span style={{ fontSize: 11, color: "rgba(255, 255, 255, 0.8)", fontWeight: 500 }}>
                                Live Catalog Showcase · Syncs Real-time with Retailer Portal
                            </span>
                        </div>

                        {newProducts.length > 1 && (
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <span style={{ fontSize: 11, color: "#D1FAE5", background: "rgba(0,0,0,0.25)", padding: "3px 9px", borderRadius: 12, fontWeight: 500 }}>
                                    Slide {newProdIndex + 1} of {newProducts.length}
                                </span>
                                <div style={{ display: "flex", gap: 4 }}>
                                    <button
                                        onClick={() => setNewProdIndex(prev => (prev - 1 + newProducts.length) % newProducts.length)}
                                        title="Previous Product"
                                        style={{ width: 28, height: 28, borderRadius: "50%", background: "rgba(255,255,255,0.15)", border: "none", color: B.white, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", transition: "all 0.2s" }}
                                    >
                                        <i className="ti ti-chevron-left" style={{ fontSize: 14 }} />
                                    </button>
                                    <button
                                        onClick={() => setNewProdIndex(prev => (prev + 1) % newProducts.length)}
                                        title="Next Product"
                                        style={{ width: 28, height: 28, borderRadius: "50%", background: "rgba(255,255,255,0.15)", border: "none", color: B.white, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", transition: "all 0.2s" }}
                                    >
                                        <i className="ti ti-chevron-right" style={{ fontSize: 14 }} />
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Active Product Content Card */}
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 16, background: "rgba(255, 255, 255, 0.08)", backdropFilter: "blur(8px)", borderRadius: 10, padding: "12px 16px", border: "1px solid rgba(255, 255, 255, 0.12)", position: "relative", zIndex: 2 }}>
                        {/* Left Details */}
                        <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 260, flex: 1 }}>
                            <div style={{ width: 48, height: 48, borderRadius: 10, background: "rgba(255, 255, 255, 0.95)", display: "flex", alignItems: "center", justifyContent: "center", color: "#065F46", fontSize: 22, boxShadow: "0 4px 10px rgba(0,0,0,0.15)", flexShrink: 0 }}>
                                <i className="ti ti-box" />
                            </div>
                            <div>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                    <span style={{ fontSize: 15, fontWeight: 700, color: B.white, letterSpacing: "-0.01em" }}>
                                        {currentNew.tradeName}
                                    </span>
                                    {currentNew.schedule && (
                                        <span style={{ fontSize: 10, fontWeight: 700, background: "rgba(245, 158, 11, 0.25)", color: "#FCD34D", border: "1px solid rgba(245, 158, 11, 0.4)", padding: "1px 6px", borderRadius: 4, textTransform: "uppercase" }}>
                                            Sched {currentNew.schedule}
                                        </span>
                                    )}
                                    <span style={{ fontSize: 10, fontWeight: 600, background: "rgba(52, 211, 153, 0.2)", color: "#6EE7B7", border: "1px solid rgba(52, 211, 153, 0.3)", padding: "1px 6px", borderRadius: 4 }}>
                                        {getCategoryLabel(currentNew.category)}
                                    </span>
                                </div>
                                <div style={{ fontSize: 11, color: "#A7F3D0", marginTop: 2, fontWeight: 500 }}>
                                    {currentNew.genericName || "Salt composition recorded"}
                                </div>
                                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.7)", marginTop: 3, display: "flex", gap: 8, flexWrap: "wrap" }}>
                                    <span>Company: <strong style={{ color: B.white }}>{currentNew.companyId?.name || "Aadya Pharma"}</strong></span>
                                    <span>·</span>
                                    <span>SKU: <code style={{ color: "#E0E7FF" }}>{currentNew.sku}</code></span>
                                    <span>·</span>
                                    <span>Pack: {currentNew.packing || "Standard"}</span>
                                </div>
                            </div>
                        </div>

                        {/* Right Pricing & Stock Info */}
                        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <div style={{ textAlign: "right" }}>
                                <div style={{ fontSize: 10, textTransform: "uppercase", color: "rgba(255,255,255,0.6)", fontWeight: 600 }}>Commercials</div>
                                <div style={{ fontSize: 14, fontWeight: 700, color: B.white }}>
                                    <span style={{ textDecoration: "line-through", opacity: 0.65, fontSize: 12, marginRight: 6 }}>₹{currentNew.mrp}</span>
                                    <span style={{ color: "#6EE7B7" }}>₹{currentNew.ptr}</span>
                                </div>
                                {newMargin && (
                                    <div style={{ fontSize: 10, color: "#34D399", fontWeight: 600 }}>
                                        Margin: {newMargin}%
                                    </div>
                                )}
                            </div>

                            <div style={{ textAlign: "right", borderLeft: "1px solid rgba(255,255,255,0.15)", paddingLeft: 14 }}>
                                <div style={{ fontSize: 10, textTransform: "uppercase", color: "rgba(255,255,255,0.6)", fontWeight: 600 }}>Warehouse Stock</div>
                                <div style={{ fontSize: 13, fontWeight: 700, color: currentNewUnits > 0 ? "#A7F3D0" : "#FCA5A5" }}>
                                    {currentNewUnits > 0 ? `${currentNewUnits.toLocaleString()} units` : "Pending Stock"}
                                </div>
                                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.7)" }}>
                                    {currentNewBatches.length} batch{currentNewBatches.length === 1 ? "" : "es"} logged
                                </div>
                            </div>

                            <button
                                onClick={() => setEditProduct(currentNew)}
                                style={{
                                    background: "rgba(255, 255, 255, 0.16)",
                                    color: B.white,
                                    border: "1px solid rgba(255,255,255,0.28)",
                                    borderRadius: 8,
                                    padding: "7px 11px",
                                    fontSize: 11,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 5,
                                    fontFamily: "inherit"
                                }}
                            >
                                <i className="ti ti-edit" style={{ fontSize: 12 }} /> Edit
                            </button>

                            <button
                                onClick={showModal}
                                style={{
                                    background: "rgba(255, 255, 255, 0.95)",
                                    color: "#065F46",
                                    border: "none",
                                    borderRadius: 8,
                                    padding: "7px 12px",
                                    fontSize: 11,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 5,
                                    fontFamily: "inherit",
                                    boxShadow: "0 2px 8px rgba(0,0,0,0.15)"
                                }}
                            >
                                <i className="ti ti-plus" style={{ fontSize: 12 }} /> Add Batch / GRN
                            </button>
                        </div>
                    </div>

                    {/* Dot Indicators */}
                    {newProducts.length > 1 && (
                        <div style={{ display: "flex", justifyContent: "center", gap: 6, marginTop: 12, position: "relative", zIndex: 2 }}>
                            {newProducts.map((p, idx) => (
                                <button
                                    key={p._id || idx}
                                    onClick={() => setNewProdIndex(idx)}
                                    title={`Slide ${idx + 1}: ${p.tradeName}`}
                                    style={{
                                        width: idx === newProdIndex ? 22 : 6,
                                        height: 6,
                                        borderRadius: 3,
                                        background: idx === newProdIndex ? "#34D399" : "rgba(255,255,255,0.3)",
                                        border: "none",
                                        cursor: "pointer",
                                        padding: 0,
                                        transition: "all 0.3s"
                                    }}
                                />
                            ))}
                        </div>
                    )}
                </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10, marginBottom: 14 }}>
                <KPICard icon="ti-box" label="Total Products" value={allProducts.length} sub="in master catalog" accent={B.navy} onClick={() => setActiveTab("products")} />
                <KPICard icon="ti-package" label="Active Batches" value={mappedInventory.length} sub="warehouse lots" accent="#059669" onClick={() => setActiveTab("batches")} />
                <KPICard icon="ti-alert-circle" label="Expiring < 30 days" value={expiring30} sub="Immediate action" accent={B.red} subColor={B.red} onClick={() => setActiveTab("batches")} />
                <KPICard icon="ti-clock" label="Expiring < 60 days" value={expiring60} sub="Plan returns" accent={B.amber} subColor={B.amber} onClick={() => setActiveTab("batches")} />
            </div>

            <Card>
                {/* Tab Switcher */}
                <div style={{ display: "flex", gap: 8, marginBottom: 14, borderBottom: `1px solid ${B.border}`, paddingBottom: 12, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <button
                            onClick={() => setActiveTab("products")}
                            style={{
                                padding: "7px 14px",
                                borderRadius: 8,
                                border: `1px solid ${activeTab === "products" ? B.navy : B.border}`,
                                background: activeTab === "products" ? B.navy : B.white,
                                color: activeTab === "products" ? B.white : B.textSecondary,
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: "pointer",
                                fontFamily: "inherit",
                                display: "flex",
                                alignItems: "center",
                                gap: 6
                            }}
                        >
                            <i className="ti ti-box" style={{ fontSize: 14 }} />
                            Product List ({allProducts.length})
                        </button>
                        <button
                            onClick={() => setActiveTab("batches")}
                            style={{
                                padding: "7px 14px",
                                borderRadius: 8,
                                border: `1px solid ${activeTab === "batches" ? B.navy : B.border}`,
                                background: activeTab === "batches" ? B.navy : B.white,
                                color: activeTab === "batches" ? B.white : B.textSecondary,
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: "pointer",
                                fontFamily: "inherit",
                                display: "flex",
                                alignItems: "center",
                                gap: 6
                            }}
                        >
                            <i className="ti ti-stack-2" style={{ fontSize: 14 }} />
                            Batch Stock ({mappedInventory.length})
                        </button>
                    </div>
                    <div style={{ fontSize: 11, color: B.textMuted }}>
                        {activeTab === "products"
                            ? `Showing ${filteredProducts.length} of ${allProducts.length} products`
                            : `Showing ${filteredBatches.length} of ${mappedInventory.length} batches`}
                    </div>
                </div>

                {/* Search & Filters */}
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12, alignItems: "center" }}>
                    <SearchInput
                        value={search}
                        onChange={setSearch}
                        placeholder={activeTab === "products" ? "Search product, salt, SKU, category, or company…" : "Search product, company, or batch no…"}
                    />
                    {activeTab === "products" && (
                        <select
                            value={categoryFilter}
                            onChange={e => setCategoryFilter(e.target.value)}
                            style={{
                                height: 34,
                                border: `1px solid ${B.border}`,
                                borderRadius: 8,
                                background: B.white,
                                fontSize: 12,
                                color: B.textPrimary,
                                padding: "0 10px",
                                fontFamily: "inherit",
                                maxWidth: 220
                            }}
                        >
                            <option value="All">All Categories ({CATEGORIES_LIST.length})</option>
                            {CATEGORIES_LIST.map(cat => (
                                <option key={cat.slug} value={cat.slug}>{cat.name}</option>
                            ))}
                        </select>
                    )}
                </div>
                <FilterChips options={scheds} active={schedFilter} onChange={setSchedFilter} />

                {loading ? (
                    <div style={{ padding: "40px", textAlign: "center", color: B.textSecondary, fontSize: 14 }}>
                        <i className="ti ti-loader" style={{ display: "inline-block", animation: "spin 1s linear infinite", fontSize: 24, marginBottom: 10 }}></i>
                        <div>Loading {activeTab === "products" ? "product catalog..." : "inventory batches..."}</div>
                    </div>
                ) : activeTab === "products" ? (
                    <DataTable
                        headers={["SKU", "Product Name", "Category", "Company", "Packing", "MRP", "PTR", "GST", "Stock", "Schedule", "Actions"]}
                        emptyText="No products found"
                        rows={filteredProducts.map((p, i) => {
                            const totalStock = stockByProduct[p._id] || 0;
                            return (
                                <tr key={p._id || i} style={{ borderBottom: `1px solid ${B.border}`, background: i % 2 === 0 ? B.white : B.surface }}>
                                    <td style={{ padding: "8px 10px", color: B.textMuted, fontSize: 11, fontFamily: "monospace" }}>{p.sku || 'N/A'}</td>
                                    <td style={{ padding: "8px 10px" }}>
                                        <div style={{ fontWeight: 600, color: B.textPrimary, display: "flex", alignItems: "center", gap: 6 }}>
                                            <span>{p.tradeName}</span>
                                            {p.isNewLaunch && (
                                                <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 5px", borderRadius: 4, background: "#DCFCE7", color: "#15803D" }}>NEW</span>
                                            )}
                                        </div>
                                        {p.genericName && (
                                            <div style={{ fontSize: 10, color: B.textMuted }}>{p.genericName}</div>
                                        )}
                                    </td>
                                    <td style={{ padding: "8px 10px", fontSize: 11, color: B.textSecondary }}>{getCategoryLabel(p.category)}</td>
                                    <td style={{ padding: "8px 10px", color: B.textSecondary }}>{p.companyId?.name || 'Aadya Pharma'}</td>
                                    <td style={{ padding: "8px 10px", fontSize: 11, color: B.textSecondary }}>{p.packing || 'Standard Pack'}</td>
                                    <td style={{ padding: "8px 10px", fontSize: 11, color: B.textMuted, textDecoration: "line-through" }}>₹{p.mrp}</td>
                                    <td style={{ padding: "8px 10px", fontWeight: 600, color: B.navy }}>₹{p.ptr}</td>
                                    <td style={{ padding: "8px 10px", fontSize: 11, color: B.textSecondary }}>{p.gstRate ?? 5}%</td>
                                    <td style={{ padding: "8px 10px", fontWeight: 600, color: totalStock > 0 ? "#059669" : B.amber }}>
                                        {totalStock > 0 ? totalStock.toLocaleString() : "0 (No batch)"}
                                    </td>
                                    <td style={{ padding: "8px 10px" }}><StatusBadge status={p.schedule || 'OTC'} /></td>
                                    <td style={{ padding: "8px 10px" }}>
                                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                            <i
                                                onClick={() => setViewProduct(p)}
                                                className="ti ti-eye"
                                                title="View Product"
                                                style={{ fontSize: 15, color: B.navyMid, cursor: "pointer" }}
                                                aria-label="View product"
                                            />
                                            <i
                                                onClick={() => setEditProduct(p)}
                                                className="ti ti-edit"
                                                title="Edit Product"
                                                style={{ fontSize: 15, color: B.textSecondary, cursor: "pointer" }}
                                                aria-label="Edit product"
                                            />
                                            <i
                                                onClick={() => setProductToDelete(p)}
                                                className="ti ti-trash"
                                                title="Delete Product"
                                                style={{ fontSize: 15, color: B.red, cursor: "pointer" }}
                                                aria-label="Delete product"
                                            />
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    />
                ) : (
                    <DataTable
                        headers={["SKU", "Product name", "Company", "Batch no.", "Stock", "Expiry", "Schedule", "Status", "Rack", "Actions"]}
                        emptyText="No batches found"
                        rows={filteredBatches.map((p, i) => (
                            <tr key={p._id || i} style={{ borderBottom: `1px solid ${B.border}`, background: p.status === "Expiring" || p.status === "Expired" ? "#FFF8F8" : i % 2 === 0 ? B.white : B.surface }}>
                                <td style={{ padding: "8px 10px", color: B.textMuted, fontSize: 11 }}>{p.id}</td>
                                <td style={{ padding: "8px 10px", fontWeight: 500 }}>{p.name}</td>
                                <td style={{ padding: "8px 10px", color: B.textSecondary }}>{p.company}</td>
                                <td style={{ padding: "8px 10px", fontFamily: "monospace", fontSize: 11, color: B.textSecondary }}>{p.batch}</td>
                                <td style={{ padding: "8px 10px", fontWeight: 500, color: p.stock < 50 ? B.red : B.textPrimary }}>{p.stock.toLocaleString()}</td>
                                <td style={{ padding: "8px 10px", color: p.status === "Expired" || p.status === "Expiring" ? B.red : B.textSecondary }}>{p.expiry}</td>
                                <td style={{ padding: "8px 10px" }}><StatusBadge status={p.schedule} /></td>
                                <td style={{ padding: "8px 10px" }}><StatusBadge status={p.status} /></td>
                                <td style={{ padding: "8px 10px", color: B.textMuted, fontFamily: "monospace", fontSize: 11 }}>{p.rack}</td>
                                <td style={{ padding: "8px 10px" }}>
                                    <div style={{ display: "flex", gap: 8 }}>
                                        <i onClick={() => setViewBatch(p)} className="ti ti-eye" title="View Batch" style={{ fontSize: 15, color: B.navyMid, cursor: "pointer" }} aria-label="View" />
                                        <i onClick={() => setEditBatch(p)} className="ti ti-edit" title="Edit Batch" style={{ fontSize: 15, color: B.textSecondary, cursor: "pointer" }} aria-label="Edit" />
                                    </div>
                                </td>
                            </tr>
                        ))}
                    />
                )}
            </Card>

            {editBatch && <EditStockModal batchData={editBatch} onClose={() => setEditBatch(null)} />}
            {viewBatch && <ViewStockModal batchData={viewBatch} onClose={() => setViewBatch(null)} />}
            {showNewProductModal && (
                <NewProductModal
                    onClose={() => setShowNewProductModal(false)}
                    onProductCreated={() => {
                        setActiveTab("products");
                        fetchInventory();
                    }}
                />
            )}
            {viewProduct && (
                <ViewProductModal
                    product={viewProduct}
                    totalStock={stockByProduct[viewProduct._id] || 0}
                    batches={batchesByProduct[viewProduct._id] || []}
                    onClose={() => setViewProduct(null)}
                    onEdit={(prod) => setEditProduct(prod)}
                />
            )}
            {editProduct && (
                <EditProductModal
                    product={editProduct}
                    existingBatch={(batchesByProduct[editProduct._id] || [])[0] || null}
                    onClose={() => setEditProduct(null)}
                    onProductUpdated={() => fetchInventory()}
                />
            )}
            {productToDelete && (
                <ConfirmModal
                    title="Delete Product?"
                    message={`Are you sure you want to delete "${productToDelete.tradeName}" (${productToDelete.sku})? This will remove the product from the Admin Catalog, Inventory Batches, and Website.`}
                    confirmText={deleting ? "Deleting..." : "Delete Product"}
                    confirmColor={B.red}
                    onConfirm={handleDeleteProduct}
                    onCancel={() => !deleting && setProductToDelete(null)}
                />
            )}
        </div>
    );
}

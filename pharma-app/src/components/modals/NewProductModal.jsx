import { useState, useEffect } from "react";
import { B } from '../../theme.js';
import api from '../../api/axios';
import { CATEGORIES_LIST, getCategoryGstRate } from '../../utils/gst.js';

function resolveCategorySlug(rawCategory) {
    if (!rawCategory) return "drops";
    const norm = String(rawCategory).toLowerCase().trim().replace(/\s+/g, '-');
    const matched = CATEGORIES_LIST.find(
        c => c.slug === rawCategory || c.slug === norm || c.name.toLowerCase() === String(rawCategory).toLowerCase().trim()
    );
    return matched ? matched.slug : rawCategory;
}

function formatMonthInput(dateVal) {
    if (!dateVal) return "";
    const d = new Date(dateVal);
    if (Number.isNaN(d.getTime())) return "";
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
}

export function NewProductModal({ onClose, onProductCreated, onProductUpdated, productToEdit = null, existingBatch = null }) {
    const isEditMode = Boolean(productToEdit && productToEdit._id);

    const [tradeName, setTradeName] = useState(productToEdit?.tradeName || "");
    const [genericName, setGenericName] = useState(productToEdit?.genericName || "");
    const [category, setCategory] = useState(() => resolveCategorySlug(productToEdit?.category));
    const [customCategory, setCustomCategory] = useState("");
    const [companyId, setCompanyId] = useState(productToEdit?.companyId?._id || productToEdit?.companyId || "");
    const [customCompany, setCustomCompany] = useState(productToEdit?.companyId?.name || productToEdit?.companyName || "");
    const [sku, setSku] = useState(productToEdit?.sku || "");
    const [packing, setPacking] = useState(productToEdit?.packing || "");
    const [schedule, setSchedule] = useState(productToEdit?.schedule || "OTC");
    const [hsnCode, setHsnCode] = useState(productToEdit?.hsnCode || "3004");
    const [gstRate, setGstRate] = useState(() => {
        if (productToEdit && productToEdit.gstRate !== undefined && productToEdit.gstRate !== null) {
            return String(productToEdit.gstRate);
        }
        return "5";
    });
    const [mrp, setMrp] = useState(productToEdit?.mrp !== undefined ? String(productToEdit.mrp) : "");
    const [ptr, setPtr] = useState(productToEdit?.ptr !== undefined ? String(productToEdit.ptr) : "");
    const [description, setDescription] = useState(productToEdit?.description || "");

    // Initial / Existing Batch Stock
    const [addInitialStock, setAddInitialStock] = useState(Boolean(existingBatch));
    const [batchNo, setBatchNo] = useState(existingBatch?.batchNo || "");
    const [expiryDate, setExpiryDate] = useState(() => formatMonthInput(existingBatch?.expiryDate));
    const [qty, setQty] = useState(existingBatch?.qtyAvailable !== undefined ? String(existingBatch.qtyAvailable) : "");
    const [rackLocation, setRackLocation] = useState(existingBatch?.rackLocation || "");
    const [supplierInvoiceNo, setSupplierInvoiceNo] = useState("");

    const [suppliersList, setSuppliersList] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const categoryInList = CATEGORIES_LIST.some(c => c.slug === category);

    useEffect(() => {
        const loadCompanies = async () => {
            try {
                const res = await api.get('/products/companies');
                const list = res.data || [];
                setSuppliersList(list);
                if (!isEditMode && list.length > 0 && !companyId) {
                    setCompanyId(list[0]._id);
                }
            } catch (err) {
                console.error("Failed to load companies:", err);
            }
        };
        loadCompanies();
    }, [isEditMode]);

    // Auto-generate SKU preview only when creating a new product
    useEffect(() => {
        if (!isEditMode && tradeName && !sku) {
            const prefix = tradeName.replace(/[^a-zA-Z0-9]/g, '').substring(0, 4).toUpperCase() || 'PROD';
            setSku(`SKU-${prefix}-${Math.floor(100 + Math.random() * 900)}`);
        }
    }, [tradeName, sku, isEditMode]);

    // Calculate Retailer Margin %
    const numMrp = parseFloat(mrp) || 0;
    const numPtr = parseFloat(ptr) || 0;
    const marginPercent = numMrp > 0 && numPtr > 0 ? (((numMrp - numPtr) / numMrp) * 100).toFixed(1) : null;

    const handleSubmit = async (e) => {
        if (e) e.preventDefault();
        setError("");

        if (!tradeName.trim()) {
            setError("Please enter the Product Trade Name.");
            return;
        }
        if (!mrp || parseFloat(mrp) <= 0) {
            setError("Please enter a valid MRP greater than 0.");
            return;
        }
        if (!ptr || parseFloat(ptr) <= 0) {
            setError("Please enter a valid PTR greater than 0.");
            return;
        }
        if (parseFloat(ptr) > parseFloat(mrp)) {
            setError("PTR cannot be higher than MRP.");
            return;
        }
        if (!customCompany.trim() && !companyId) {
            setError("Please enter the manufacturer/supplier name.");
            return;
        }

        if (addInitialStock) {
            if (!batchNo.trim() || !expiryDate || !qty || parseInt(qty, 10) <= 0) {
                setError("Please fill all stock batch fields (Batch, Expiry, Qty) or uncheck stock batch.");
                return;
            }
        }

        try {
            setLoading(true);

            const typedCompany = customCompany.trim();
            let resolvedCompanyId;
            let resolvedCompanyName;

            if (typedCompany) {
                const matchedByName = suppliersList.find(
                    s => s.name?.toLowerCase() === typedCompany.toLowerCase()
                );
                if (matchedByName) {
                    resolvedCompanyId = matchedByName._id;
                } else {
                    resolvedCompanyName = typedCompany;
                }
            } else if (companyId) {
                resolvedCompanyId = companyId;
            }

            const resolvedCategory = category === "other" && customCategory.trim()
                ? customCategory.trim()
                : category.trim();

            const payload = {
                tradeName: tradeName.trim(),
                genericName: genericName.trim(),
                category: resolvedCategory,
                companyId: resolvedCompanyId,
                companyName: resolvedCompanyName,
                sku: sku.trim(),
                packing: packing.trim() || "Standard Pack",
                schedule: schedule.trim() || "OTC",
                hsnCode: hsnCode.trim(),
                gstRate: gstRate !== "" && !Number.isNaN(parseFloat(gstRate)) ? parseFloat(gstRate) : 0,
                mrp: parseFloat(mrp),
                ptr: parseFloat(ptr),
                description: description.trim(),
                initialBatch: addInitialStock ? {
                    batchId: existingBatch?._id || undefined,
                    batchNo: batchNo.trim(),
                    expiryDate,
                    qty: parseInt(qty, 10),
                    rackLocation: rackLocation.trim(),
                    supplierInvoiceNo: supplierInvoiceNo.trim()
                } : undefined
            };

            let res;
            if (isEditMode) {
                res = await api.put(`/products/${productToEdit._id}`, payload);
            } else {
                res = await api.post('/products', payload);
            }

            // Notify app listeners to refresh inventory & product tables
            window.dispatchEvent(new Event('inventory-updated'));
            window.dispatchEvent(new Event('products-updated'));

            if (isEditMode && onProductUpdated) {
                onProductUpdated(res.data.product);
            } else if (!isEditMode && onProductCreated) {
                onProductCreated(res.data.product);
            }
            onClose();
        } catch (err) {
            console.error(`Failed to ${isEditMode ? 'update' : 'create'} product:`, err);
            setError(err.response?.data?.message || `Failed to ${isEditMode ? 'update' : 'create'} product. Please verify fields.`);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1100, backdropFilter: "blur(2px)" }}>
            <div style={{ background: B.white, borderRadius: 14, width: "min(780px, 95vw)", maxHeight: "92vh", display: "flex", flexDirection: "column", boxShadow: "0 12px 40px rgba(0,0,0,0.22)" }}>
                {/* Header */}
                <div style={{ padding: "16px 20px", borderBottom: `1px solid ${B.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                        <div style={{ fontSize: 16, fontWeight: 600, color: B.textPrimary, display: "flex", alignItems: "center", gap: 8 }}>
                            <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 26, height: 26, borderRadius: 6, background: isEditMode ? "#EFF6FF" : "#E6F4EA", color: isEditMode ? "#1D4ED8" : "#137333", fontSize: 14 }}>
                                <i className={`ti ${isEditMode ? "ti-edit" : "ti-box"}`} />
                            </span>
                            {isEditMode ? `Edit Product: ${productToEdit.tradeName}` : "Add New Product to Catalog"}
                        </div>
                        <div style={{ fontSize: 11, color: B.textSecondary, marginTop: 2 }}>
                            {isEditMode
                                ? "Update master product profile · Syncs immediately with Admin Catalog & Retailer Portal"
                                : "Create master product profile · Automatic announcement banner on Retailer Portal"}
                        </div>
                    </div>
                    <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: B.textMuted, fontSize: 20, display: "flex" }} aria-label="Close">
                        <i className="ti ti-x" aria-hidden="true" />
                    </button>
                </div>

                {/* Content */}
                <div style={{ padding: "18px 20px", overflowY: "auto", flex: 1 }}>
                    {error && (
                        <div style={{ marginBottom: 16, padding: "10px 14px", background: "#FFF8F8", color: B.red, fontSize: 12, borderRadius: 8, border: "1px solid #FFE5E5", display: "flex", alignItems: "center", gap: 8 }}>
                            <i className="ti ti-alert-circle" style={{ fontSize: 16 }} />
                            <span>{error}</span>
                        </div>
                    )}

                    {/* Announcement / Sync Notice */}
                    <div style={{ marginBottom: 16, padding: "10px 14px", background: isEditMode ? "#EFF6FF" : "#F0FDF4", border: `1px solid ${isEditMode ? "#BFDBFE" : "#BBF7D0"}`, borderRadius: 8, display: "flex", alignItems: "flex-start", gap: 10 }}>
                        <i className={`ti ${isEditMode ? "ti-refresh" : "ti-speakerphone"}`} style={{ fontSize: 18, color: isEditMode ? "#2563EB" : "#16A34A", marginTop: 1 }} />
                        <div style={{ fontSize: 11, color: isEditMode ? "#1E40AF" : "#166534", lineHeight: 1.4 }}>
                            {isEditMode ? (
                                <>
                                    <strong style={{ display: "block", marginBottom: 2 }}>Live Catalog Synchronization</strong>
                                    Any changes saved here will update the Admin Dashboard product list, Banner, and Our Products section across the Retailer Portal.
                                </>
                            ) : (
                                <>
                                    <strong style={{ display: "block", marginBottom: 2 }}>📢 Automatic Retailer Live Announcement</strong>
                                    Saving this product will instantly publish a <strong>"NEW PRODUCT IS ADDED IN OUR CATEGORY"</strong> banner across the Retailer Portal with verified details, keeping all connected retailers up to date.
                                </>
                            )}
                        </div>
                    </div>

                    <form onSubmit={handleSubmit}>
                        {/* Section 1: Basic Information */}
                        <div style={{ marginBottom: 18 }}>
                            <div style={{ fontSize: 12, fontWeight: 600, color: B.navy, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 10 }}>
                                1. Product Master Details
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 12, marginBottom: 12 }}>
                                <div>
                                    <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Trade Name (Brand Name) *</label>
                                    <input
                                        type="text"
                                        value={tradeName}
                                        onChange={e => setTradeName(e.target.value)}
                                        placeholder="e.g. Augmentin 625 Duo, Dolo 650"
                                        required
                                        style={{ width: "100%", height: 36, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.surface, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                    />
                                </div>
                                <div>
                                    <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Generic / Salt Formula</label>
                                    <input
                                        type="text"
                                        value={genericName}
                                        onChange={e => setGenericName(e.target.value)}
                                        placeholder="e.g. Amoxicillin + Clavulanic Acid"
                                        style={{ width: "100%", height: 36, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.surface, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                    />
                                </div>
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
                                <div>
                                    <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Category (Confirmed GST Slab) *</label>
                                    <select
                                        value={category}
                                        onChange={e => {
                                            const newCat = e.target.value;
                                            setCategory(newCat);
                                            const resolved = getCategoryGstRate(newCat, tradeName);
                                            setGstRate(String(resolved));
                                        }}
                                        style={{ width: "100%", height: 36, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.surface, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                    >
                                        {!categoryInList && category && (
                                            <option value={category}>{category}</option>
                                        )}
                                        {CATEGORIES_LIST.map(cat => (
                                            <option key={cat.slug} value={cat.slug}>
                                                {cat.name} — {cat.rate} GST
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Packaging Size *</label>
                                    <input
                                        type="text"
                                        value={packing}
                                        onChange={e => setPacking(e.target.value)}
                                        placeholder="e.g. 10x10 Strip, 100ml Bottle"
                                        style={{ width: "100%", height: 36, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.surface, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                    />
                                </div>

                                <div>
                                    <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Drug Schedule</label>
                                    <input
                                        type="text"
                                        value={schedule}
                                        onChange={e => setSchedule(e.target.value)}
                                        placeholder="e.g. OTC, Schedule H, H1, X"
                                        style={{ width: "100%", height: 36, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.surface, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                    />
                                </div>
                            </div>

                            {category === "other" && (
                                <div style={{ marginBottom: 12 }}>
                                    <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Custom Category Name *</label>
                                    <input
                                        type="text"
                                        value={customCategory}
                                        onChange={e => setCustomCategory(e.target.value)}
                                        placeholder="Type custom category name..."
                                        style={{ width: "100%", height: 36, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.surface, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                    />
                                </div>
                            )}

                            {/* Manufacturer Selection */}
                            <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 12 }}>
                                <div>
                                    <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Manufacturer / Supplier *</label>
                                    <input
                                        type="text"
                                        value={customCompany}
                                        onChange={e => {
                                            setCustomCompany(e.target.value);
                                            setCompanyId("");
                                        }}
                                        placeholder="Enter Manufacturer Name (e.g. Cipla, Sun Pharma)"
                                        style={{ width: "100%", height: 36, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.surface, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                    />
                                </div>

                                <div>
                                    <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>SKU / Barcode</label>
                                    <input
                                        type="text"
                                        value={sku}
                                        onChange={e => setSku(e.target.value)}
                                        placeholder="Auto-generated or custom"
                                        style={{ width: "100%", height: 36, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.surface, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Section 2: Pricing & Commercials */}
                        <div style={{ marginBottom: 18, padding: "14px", background: B.surface, borderRadius: 10, border: `1px solid ${B.border}` }}>
                            <div style={{ fontSize: 12, fontWeight: 600, color: B.navy, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 10 }}>
                                2. Commercial Pricing & Tax
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.2fr", gap: 12, alignItems: "center" }}>
                                <div>
                                    <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>MRP (₹) *</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={mrp}
                                        onChange={e => setMrp(e.target.value)}
                                        placeholder="e.g. 120.00"
                                        required
                                        style={{ width: "100%", height: 36, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 13, fontWeight: 600, padding: "0 10px", background: B.white, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                    />
                                </div>

                                <div>
                                    <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>PTR (Retailer Price ₹) *</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={ptr}
                                        onChange={e => setPtr(e.target.value)}
                                        placeholder="e.g. 95.00"
                                        required
                                        style={{ width: "100%", height: 36, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 13, fontWeight: 600, padding: "0 10px", background: B.white, color: B.navy, boxSizing: "border-box", fontFamily: "inherit" }}
                                    />
                                </div>

                                <div>
                                    <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Retailer Margin Preview</label>
                                    <div style={{ height: 36, display: "flex", alignItems: "center", padding: "0 12px", background: marginPercent && marginPercent > 0 ? "#ECFDF5" : "#F3F4F6", borderRadius: 8, border: `1px solid ${marginPercent && marginPercent > 0 ? "#A7F3D0" : B.border}`, fontSize: 12, fontWeight: 600, color: marginPercent && marginPercent > 0 ? "#059669" : B.textMuted }}>
                                        {marginPercent ? `${marginPercent}% Retailer Margin (₹${(numMrp - numPtr).toFixed(2)})` : "Enter MRP & PTR"}
                                    </div>
                                </div>
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
                                <div>
                                    <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>HSN Code</label>
                                    <input
                                        type="text"
                                        value={hsnCode}
                                        onChange={e => setHsnCode(e.target.value)}
                                        placeholder="3004"
                                        style={{ width: "100%", height: 34, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.white, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                    />
                                </div>
                                <div>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                                        <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary }}>GST Rate (%)</label>
                                        <div style={{ display: "flex", gap: 4 }}>
                                            <button type="button" onClick={() => setGstRate("5")} style={{ fontSize: 10, padding: "1px 6px", borderRadius: 4, border: `1px solid ${gstRate === "5" ? "#3B82F6" : B.border}`, background: gstRate === "5" ? "#EFF6FF" : B.white, color: gstRate === "5" ? "#1D4ED8" : B.textSecondary, cursor: "pointer", fontWeight: 600 }}>5%</button>
                                            <button type="button" onClick={() => setGstRate("18")} style={{ fontSize: 10, padding: "1px 6px", borderRadius: 4, border: `1px solid ${gstRate === "18" ? "#8B5CF6" : B.border}`, background: gstRate === "18" ? "#F5F3FF" : B.white, color: gstRate === "18" ? "#6D28D9" : B.textSecondary, cursor: "pointer", fontWeight: 600 }}>18%</button>
                                        </div>
                                    </div>
                                    <input
                                        type="number"
                                        step="0.1"
                                        value={gstRate}
                                        onChange={e => setGstRate(e.target.value)}
                                        placeholder="e.g. 5, 18"
                                        style={{ width: "100%", height: 34, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.white, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Section 3: Product Description / Retailer Highlights */}
                        <div style={{ marginBottom: 18 }}>
                            <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>
                                Product Highlights & Indications (Visible to Retailers)
                            </label>
                            <textarea
                                value={description}
                                onChange={e => setDescription(e.target.value)}
                                rows={2}
                                placeholder="e.g. Indicated for respiratory tract and soft tissue infections. 10 strips per box."
                                style={{ width: "100%", border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "8px 10px", background: B.surface, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit", resize: "vertical" }}
                            />
                        </div>

                        {/* Section 4: Initial / Primary Batch / Inventory Stock */}
                        <div style={{ marginBottom: 16, border: `1px solid ${B.border}`, borderRadius: 10, overflow: "hidden" }}>
                            <div
                                onClick={() => setAddInitialStock(!addInitialStock)}
                                style={{ padding: "12px 14px", background: addInitialStock ? "#F8FAFC" : B.white, display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer", userSelect: "none" }}
                            >
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <input
                                        type="checkbox"
                                        checked={addInitialStock}
                                        onChange={e => setAddInitialStock(e.target.checked)}
                                        onClick={e => e.stopPropagation()}
                                        style={{ cursor: "pointer" }}
                                    />
                                    <span style={{ fontSize: 12, fontWeight: 600, color: B.textPrimary }}>
                                        {isEditMode && existingBatch
                                            ? "Update Primary Stock Batch Details (GRN)"
                                            : "Receive Initial Stock / Opening Batch (GRN)"}
                                    </span>
                                </div>
                                <span style={{ fontSize: 11, color: B.textMuted }}>
                                    {addInitialStock
                                        ? (isEditMode && existingBatch ? "Will update linked inventory batch" : "Will create active batch & purchase record")
                                        : "Click to manage stock batch"}
                                </span>
                            </div>

                            {addInitialStock && (
                                <div style={{ padding: "14px", borderTop: `1px solid ${B.border}`, background: "#F8FAFC" }}>
                                    <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
                                        <div>
                                            <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Batch No. *</label>
                                            <input
                                                type="text"
                                                value={batchNo}
                                                onChange={e => setBatchNo(e.target.value)}
                                                placeholder="e.g. BATCH-001"
                                                style={{ width: "100%", height: 34, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.white, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                            />
                                        </div>
                                        <div>
                                            <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Expiry (YYYY-MM) *</label>
                                            <input
                                                type="month"
                                                value={expiryDate}
                                                onChange={e => setExpiryDate(e.target.value)}
                                                style={{ width: "100%", height: 34, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.white, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                            />
                                        </div>
                                        <div>
                                            <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>{isEditMode && existingBatch ? "Available Qty *" : "Opening Qty *"}</label>
                                            <input
                                                type="number"
                                                min="1"
                                                value={qty}
                                                onChange={e => setQty(e.target.value)}
                                                placeholder="e.g. 100"
                                                style={{ width: "100%", height: 34, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.white, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                            />
                                        </div>
                                        <div>
                                            <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Rack Location</label>
                                            <input
                                                type="text"
                                                value={rackLocation}
                                                onChange={e => setRackLocation(e.target.value)}
                                                placeholder="e.g. R-04"
                                                style={{ width: "100%", height: 34, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.white, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Supplier Invoice / DC No. (Optional)</label>
                                        <input
                                            type="text"
                                            value={supplierInvoiceNo}
                                            onChange={e => setSupplierInvoiceNo(e.target.value)}
                                            placeholder="Leave empty for auto-generated opening invoice"
                                            style={{ width: "100%", height: 34, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.white, color: B.textPrimary, boxSizing: "border-box", fontFamily: "inherit" }}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>
                    </form>
                </div>

                {/* Footer */}
                <div style={{ padding: "14px 20px", borderTop: `1px solid ${B.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", background: B.surface }}>
                    <div style={{ fontSize: 11, color: B.textMuted }}>
                        * Required fields for product catalog master
                    </div>
                    <div style={{ display: "flex", gap: 10 }}>
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={loading}
                            style={{ padding: "8px 16px", border: `1px solid ${B.border}`, borderRadius: 8, background: B.white, fontSize: 12, fontWeight: 500, color: B.textPrimary, cursor: "pointer", fontFamily: "inherit" }}
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={loading}
                            style={{ padding: "8px 18px", border: "none", borderRadius: 8, background: B.navy, fontSize: 12, fontWeight: 500, color: B.white, cursor: loading ? "not-allowed" : "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 6, opacity: loading ? 0.7 : 1 }}
                        >
                            {loading ? (
                                <>
                                    <i className="ti ti-loader" style={{ display: "inline-block", animation: "spin 1s linear infinite" }} />
                                    {isEditMode ? "Saving Changes..." : "Saving & Announcing..."}
                                </>
                            ) : (
                                <>
                                    <i className={`ti ${isEditMode ? "ti-check" : "ti-plus"}`} />
                                    {isEditMode ? "Save Product Changes" : "Save Product & Broadcast"}
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

export function EditProductModal({ product, existingBatch, onClose, onProductUpdated }) {
    return (
        <NewProductModal
            productToEdit={product}
            existingBatch={existingBatch}
            onClose={onClose}
            onProductUpdated={onProductUpdated}
        />
    );
}

export function ViewProductModal({ product, totalStock = 0, batches = [], onClose, onEdit }) {
    if (!product) return null;
    const catMatch = CATEGORIES_LIST.find(c => c.slug === product.category || c.name.toLowerCase() === String(product.category || "").toLowerCase());
    const catName = catMatch ? catMatch.name : (product.category || "General");
    const marginPercent = product.mrp > 0 && product.ptr > 0
        ? (((product.mrp - product.ptr) / product.mrp) * 100).toFixed(1)
        : "0.0";

    return (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1100, backdropFilter: "blur(2px)" }}>
            <div style={{ background: B.white, borderRadius: 14, width: "min(620px, 95vw)", maxHeight: "90vh", overflow: "auto", boxShadow: "0 12px 40px rgba(0,0,0,0.22)" }}>
                <div style={{ padding: "16px 20px", borderBottom: `1px solid ${B.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                        <div style={{ fontSize: 16, fontWeight: 600, color: B.textPrimary }}>{product.tradeName}</div>
                        <div style={{ fontSize: 11, color: B.textSecondary, marginTop: 2 }}>SKU: {product.sku} · {catName}</div>
                    </div>
                    <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: B.textMuted, fontSize: 20 }}>
                        <i className="ti ti-x" aria-hidden="true" />
                    </button>
                </div>
                <div style={{ padding: "18px 20px", fontSize: 12, color: B.textSecondary, lineHeight: 1.7 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
                        <div><strong>Trade Name:</strong> <span style={{ color: B.textPrimary }}>{product.tradeName}</span></div>
                        <div><strong>Generic / Salt:</strong> <span style={{ color: B.textPrimary }}>{product.genericName || "—"}</span></div>
                        <div><strong>Manufacturer:</strong> <span style={{ color: B.textPrimary }}>{product.companyId?.name || "Aadya Medicine Agencies"}</span></div>
                        <div><strong>Category:</strong> <span style={{ color: B.textPrimary }}>{catName}</span></div>
                        <div><strong>Packing:</strong> <span style={{ color: B.textPrimary }}>{product.packing || "Standard Pack"}</span></div>
                        <div><strong>Schedule:</strong> <span style={{ color: B.textPrimary }}>{product.schedule || "OTC"}</span></div>
                        <div><strong>HSN Code:</strong> <span style={{ color: B.textPrimary }}>{product.hsnCode || "—"}</span></div>
                        <div><strong>GST Rate:</strong> <span style={{ color: B.textPrimary }}>{product.gstRate ?? 5}%</span></div>
                        <div><strong>MRP:</strong> <span style={{ color: B.textPrimary, fontWeight: 600 }}>₹{product.mrp}</span></div>
                        <div><strong>PTR (Selling Price):</strong> <span style={{ color: B.navy, fontWeight: 600 }}>₹{product.ptr} ({marginPercent}% margin)</span></div>
                        <div><strong>Total Warehouse Stock:</strong> <span style={{ color: totalStock > 0 ? "#059669" : B.red, fontWeight: 600 }}>{totalStock} units ({batches.length} batch{batches.length === 1 ? "" : "es"})</span></div>
                    </div>
                    {product.description && (
                        <div style={{ padding: "10px 12px", background: B.surface, borderRadius: 8, border: `1px solid ${B.border}`, marginBottom: 16 }}>
                            <strong style={{ display: "block", marginBottom: 4, color: B.textPrimary }}>Description / Indications</strong>
                            <div>{product.description}</div>
                        </div>
                    )}
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                        {onEdit && (
                            <button onClick={() => { onClose(); onEdit(product); }} style={{ padding: "8px 16px", border: "none", borderRadius: 8, background: B.navy, fontSize: 12, fontWeight: 500, color: B.white, cursor: "pointer" }}>
                                <i className="ti ti-edit" style={{ marginRight: 5 }} /> Edit Product
                            </button>
                        )}
                        <button onClick={onClose} style={{ padding: "8px 16px", border: `1px solid ${B.border}`, borderRadius: 8, background: B.white, fontSize: 12, color: B.textPrimary, cursor: "pointer" }}>Close</button>
                    </div>
                </div>
            </div>
        </div>
    );
}

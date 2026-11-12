import { useState, useEffect } from "react";
import { B } from '../../theme.js';
import api from '../../api/axios';
import { getCategoryGstRate } from '../../utils/gst.js';

export function NewOrderModal({ onClose }) {
    const [retailer, setRetailer] = useState("");
    const [items, setItems] = useState([{ product: "", qty: "", rate: "" }]);
    const [retailersList, setRetailersList] = useState([]);
    const [inventoryList, setInventoryList] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchLookups = async () => {
            try {
                const [retRes, invRes] = await Promise.all([
                    api.get('/retailers'),
                    api.get('/inventory')
                ]);
                setRetailersList(retRes.data || []);
                setInventoryList(invRes.data || []);
            } catch (err) {
                console.error("Failed to fetch lookup data", err);
                setError("Failed to load retailers or inventory.");
            }
        };
        fetchLookups();
    }, []);

    const addItem = () => setItems([...items, { product: "", qty: "", rate: "" }]);
    const removeItem = i => setItems(items.filter((_, idx) => idx !== i));
    const updateItem = (i, field, val) => {
        const next = [...items];
        next[i] = { ...next[i], [field]: val };
        setItems(next);
    };

    const total = items.reduce((s, it) => {
        const v = parseFloat(it.qty || 0) * parseFloat(it.rate || 0);
        return s + (isNaN(v) ? 0 : v);
    }, 0);

    return (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
            <div style={{ background: B.white, borderRadius: 14, width: "min(680px,95vw)", maxHeight: "85vh", overflow: "auto", boxShadow: "0 8px 32px rgba(0,0,0,0.18)" }}>
                {/* Header */}
                <div style={{ padding: "16px 20px", borderBottom: `1px solid ${B.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                        <div style={{ fontSize: 15, fontWeight: 500, color: B.textPrimary }}>New order</div>
                        <div style={{ fontSize: 11, color: B.textSecondary, marginTop: 2 }}>Create a manual order for a retailer</div>
                    </div>
                    <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: B.textMuted, fontSize: 20, display: "flex" }} aria-label="Close">
                        <i className="ti ti-x" aria-hidden="true" />
                    </button>
                </div>

                <div style={{ padding: "16px 20px" }}>
                    {/* Retailer input */}
                    <div style={{ marginBottom: 14 }}>
                        <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Retailer *</label>
                        <input type="text" value={retailer} onChange={e => setRetailer(e.target.value)} placeholder="e.g. Apollo Pharmacy, Aditya medical store"
                            style={{ width: "100%", height: 34, border: `1px solid ${error?.includes('Credit Limit') ? B.red : B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.surface, color: B.textPrimary, fontFamily: "inherit", boxSizing: "border-box" }} />
                    </div>

                    {/* Items */}
                    <div style={{ marginBottom: 14 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                            <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary }}>Order items *</label>
                            <button onClick={addItem} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 11, color: B.navyMid, display: "flex", alignItems: "center", gap: 4, fontFamily: "inherit" }}>
                                <i className="ti ti-plus" style={{ fontSize: 12 }} aria-hidden="true" /> Add item
                            </button>
                        </div>
                        <div style={{ border: `1px solid ${B.border}`, borderRadius: 8, overflow: "hidden" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                                <thead>
                                    <tr style={{ background: B.surface, borderBottom: `1px solid ${B.border}` }}>
                                        <th style={{ padding: "7px 10px", textAlign: "left", fontWeight: 500, color: B.textSecondary, fontSize: 11 }}>Product</th>
                                        <th style={{ padding: "7px 10px", textAlign: "left", fontWeight: 500, color: B.textSecondary, fontSize: 11, width: 70 }}>Qty</th>
                                        <th style={{ padding: "7px 10px", textAlign: "left", fontWeight: 500, color: B.textSecondary, fontSize: 11, width: 80 }}>Rate (₹)</th>
                                        <th style={{ padding: "7px 10px", textAlign: "right", fontWeight: 500, color: B.textSecondary, fontSize: 11, width: 80 }}>Amount</th>
                                        <th style={{ width: 32 }}></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {items.map((it, i) => (
                                        <tr key={i} style={{ borderBottom: i < items.length - 1 ? `1px solid ${B.border}` : "none" }}>
                                            <td style={{ padding: "6px 8px" }}>
                                                <input type="text" value={it.product} onChange={e => updateItem(i, "product", e.target.value)} placeholder="Product Name"
                                                    style={{ width: "100%", height: 30, border: `1px solid ${B.border}`, borderRadius: 6, fontSize: 11, padding: "0 6px", background: B.white, fontFamily: "inherit", boxSizing: "border-box" }} />
                                            </td>
                                            <td style={{ padding: "6px 8px" }}>
                                                <input type="number" value={it.qty} onChange={e => updateItem(i, "qty", e.target.value)} placeholder="0"
                                                    style={{ width: "100%", height: 30, border: `1px solid ${B.border}`, borderRadius: 6, fontSize: 11, padding: "0 6px", background: B.white, fontFamily: "inherit" }} />
                                            </td>
                                            <td style={{ padding: "6px 8px" }}>
                                                <input type="number" value={it.rate} onChange={e => updateItem(i, "rate", e.target.value)} placeholder="0.00"
                                                    style={{ width: "100%", height: 30, border: `1px solid ${B.border}`, borderRadius: 6, fontSize: 11, padding: "0 6px", background: B.white, fontFamily: "inherit" }} />
                                            </td>
                                            <td style={{ padding: "6px 10px", textAlign: "right", fontWeight: 500, color: B.textPrimary }}>
                                                ₹{(parseFloat(it.qty || 0) * parseFloat(it.rate || 0) || 0).toFixed(2)}
                                            </td>
                                            <td style={{ padding: "6px 6px", textAlign: "center" }}>
                                                {items.length > 1 && (
                                                    <button onClick={() => removeItem(i)} style={{ background: "none", border: "none", cursor: "pointer", color: B.red, fontSize: 14, display: "flex" }} aria-label="Remove item">
                                                        <i className="ti ti-trash" aria-hidden="true" />
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            <div style={{ padding: "8px 12px", borderTop: `1px solid ${B.border}`, background: B.surface, display: "flex", justifyContent: "flex-end", gap: 16 }}>
                                <span style={{ fontSize: 11, color: B.textSecondary }}>Subtotal</span>
                                <span style={{ fontSize: 13, fontWeight: 500, color: B.textPrimary }}>₹{total.toFixed(2)}</span>
                            </div>
                        </div>
                    </div>

                    {/* Notes */}
                    <div style={{ marginBottom: 16 }}>
                        <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Notes (optional)</label>
                        <textarea rows={2} placeholder="Delivery instructions, urgency, special requirements…"
                            style={{ width: "100%", border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "8px 10px", fontFamily: "inherit", resize: "vertical", boxSizing: "border-box", background: B.surface }} />
                    </div>

                    {/* Actions */}
                    {error && (
                        <div style={{ marginBottom: 14, padding: "10px 12px", background: "#fef2f2", border: "1px solid #f87171", borderRadius: 8, color: "#b91c1c", fontSize: 12 }}>
                            {error}
                        </div>
                    )}
                    <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                        <button onClick={onClose} disabled={loading} style={{ padding: "8px 16px", border: `1px solid ${B.border}`, borderRadius: 8, background: B.white, fontSize: 12, color: B.textSecondary, cursor: loading ? "not-allowed" : "pointer", fontFamily: "inherit" }}>Cancel</button>
                        <button onClick={async () => {
                            if (!retailer || items.some(i => !i.product || !i.qty)) {
                                setError("Please fill in all required fields.");
                                return;
                            }
                            try {
                                setLoading(true);
                                setError(null);
                                const matchedRetailer = retailersList.find(r => r._id === retailer || r.name?.toLowerCase() === retailer?.trim().toLowerCase());
                                const finalRetailerId = matchedRetailer ? matchedRetailer._id : retailer;

                                const finalItems = items.map(it => {
                                    const matched = inventoryList.find(inv => inv._id === it.product || inv.name?.toLowerCase() === it.product?.trim().toLowerCase());
                                    const prodObj = matched?.productId || matched;
                                    const finalProdId = prodObj?._id || prodObj || it.product;
                                    const prodGst = prodObj?.gstRate || getCategoryGstRate(prodObj?.category, prodObj?.tradeName);
                                    return {
                                        productId: finalProdId,
                                        qtyOrdered: parseInt(it.qty, 10),
                                        rate: parseFloat(it.rate || (matched?.ptr) || 0),
                                        gstRate: prodGst
                                    };
                                });

                                const body = {
                                    retailerId: finalRetailerId,
                                    items: finalItems,
                                    paymentMode: "Credit"
                                };
                                const res = await api.post('/orders', body);
                                // Success or 202 Credit Hold
                                window.dispatchEvent(new Event('order-added'));
                                onClose();
                            } catch (err) {
                                if (err.response?.status === 400 || err.response?.status === 422) {
                                    // Our custom credit limit or FEFO error message
                                    setError(err.response.data.message);
                                } else {
                                    setError("An unexpected error occurred. Please try again.");
                                }
                            } finally {
                                setLoading(false);
                            }
                        }} disabled={loading} style={{ padding: "8px 16px", border: "none", borderRadius: 8, background: B.navy, color: B.white, fontSize: 12, fontWeight: 500, cursor: loading ? "not-allowed" : "pointer", fontFamily: "inherit", opacity: loading ? 0.7 : 1 }}>
                            {loading ? "Placing..." : "Place order"}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}


export function UpdateOrderStatusModal({ orderId, currentStatus, onClose }) {
    const [status, setStatus] = useState(currentStatus);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    const validStatuses = ['Pending', 'Confirmed', 'Processing', 'Dispatched', 'Out for Delivery', 'Delivered', 'Cancelled', 'Credit Hold'];

    return (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
            <div style={{ background: B.white, borderRadius: 14, width: "min(400px,95vw)", boxShadow: "0 8px 32px rgba(0,0,0,0.18)" }}>
                <div style={{ padding: "16px 20px", borderBottom: `1px solid ${B.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                        <div style={{ fontSize: 15, fontWeight: 500, color: B.textPrimary }}>Update Status</div>
                        <div style={{ fontSize: 11, color: B.textSecondary, marginTop: 2 }}>{orderId}</div>
                    </div>
                    <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: B.textMuted, fontSize: 20, display: "flex" }}>
                        <i className="ti ti-x" aria-hidden="true" />
                    </button>
                </div>

                <div style={{ padding: "16px 20px" }}>
                    <div style={{ marginBottom: 14 }}>
                        <label style={{ fontSize: 11, fontWeight: 500, color: B.textSecondary, display: "block", marginBottom: 4 }}>Order Status *</label>
                        <input type="text" value={status} onChange={e => setStatus(e.target.value)} placeholder="e.g. Confirmed, Processing, Dispatched, Delivered"
                            style={{ width: "100%", height: 34, border: `1px solid ${B.border}`, borderRadius: 8, fontSize: 12, padding: "0 10px", background: B.surface, color: B.textPrimary, fontFamily: "inherit", boxSizing: "border-box" }} />
                    </div>

                    {error && (
                        <div style={{ marginBottom: 14, padding: "10px 12px", background: "#fef2f2", border: "1px solid #f87171", borderRadius: 8, color: "#b91c1c", fontSize: 12 }}>
                            {error}
                        </div>
                    )}

                    <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                        <button onClick={onClose} disabled={loading} style={{ padding: "8px 16px", border: `1px solid ${B.border}`, borderRadius: 8, background: B.white, fontSize: 12, color: B.textSecondary, cursor: loading ? "not-allowed" : "pointer", fontFamily: "inherit" }}>Cancel</button>
                        <button onClick={async () => {
                            try {
                                setLoading(true);
                                setError(null);
                                await api.patch(`/orders/${orderId}/status`, { status });
                                window.dispatchEvent(new Event('order-added')); // Re-fetch list
                                onClose();
                            } catch (err) {
                                setError(err.response?.data?.message || "An unexpected error occurred.");
                            } finally {
                                setLoading(false);
                            }
                        }} disabled={loading || status === currentStatus} style={{ padding: "8px 16px", border: "none", borderRadius: 8, background: B.navy, color: B.white, fontSize: 12, fontWeight: 500, cursor: (loading || status === currentStatus) ? "not-allowed" : "pointer", fontFamily: "inherit", opacity: (loading || status === currentStatus) ? 0.7 : 1 }}>
                            {loading ? "Saving..." : "Update status"}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}


export function ViewOrderModal({ order, autoPrint, onClose }) {
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (autoPrint) {
            setTimeout(() => window.print(), 100);
        }
    }, [autoPrint]);

    if (!order) return null;

    const shipping = order.shippingAddress || (order.retailerId?.addressLine1 ? {
        shopName: order.retailerId.shopName || order.retailerId.name,
        addressLine1: order.retailerId.addressLine1,
        addressLine2: order.retailerId.addressLine2,
        city: order.retailerId.city,
        state: order.retailerId.state,
        pinCode: order.retailerId.pinCode,
        deliveryPhone: order.retailerId.deliveryPhone
    } : null);

    const formattedAddress = shipping
        ? `${shipping.shopName || order.retailerId?.name || ''}\n${shipping.addressLine1 || ''}${shipping.addressLine2 ? ', ' + shipping.addressLine2 : ''}\n${shipping.city || ''} - ${shipping.pinCode || ''}, ${shipping.state || ''}\nContact: ${shipping.deliveryPhone || ''}`.trim()
        : (order.retailerId ? `${order.retailerId.name}, ${order.retailerId.city}` : '');

    const handleCopyAddress = () => {
        if (!formattedAddress) return;
        navigator.clipboard.writeText(formattedAddress);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
    };

    return (
        <div className="print-modal-overlay" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", justifyContent: "center", alignItems: "flex-start", zIndex: 1000, overflowY: "auto", padding: 20 }}>
            <div className="print-modal-content" style={{ background: B.white, width: "100%", maxWidth: 840, padding: 40, borderRadius: 8, boxShadow: "0 10px 30px rgba(0,0,0,0.2)" }}>
                <div className="no-print" style={{ display: "flex", justifyContent: "flex-end", marginBottom: 20, gap: 10 }}>
                    <button onClick={() => window.print()} style={{ padding: "8px 16px", background: B.navy, color: B.white, border: "none", borderRadius: 6, cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}><i className="ti ti-printer" /> Print Invoice</button>
                    <button onClick={onClose} style={{ padding: "8px 16px", background: B.surface, border: `1px solid ${B.border}`, borderRadius: 6, cursor: "pointer" }}>Close</button>
                </div>
                
                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: `2px solid ${B.border}`, paddingBottom: 20, marginBottom: 20 }}>
                    <div>
                        <h1 style={{ margin: 0, color: B.navyMid, fontSize: 24 }}>INVOICE</h1>
                        <p style={{ margin: "5px 0 0 0", color: B.textSecondary }}>Order #: {order.orderId}</p>
                        <p style={{ margin: "2px 0 0 0", color: B.textSecondary }}>Date: {new Date(order.createdAt).toLocaleString('en-IN')}</p>
                    </div>
                    <div style={{ textAlign: "right" }}>
                        <h2 style={{ margin: 0, fontSize: 18 }}>Aadya Medicine Agencies</h2>
                        <p style={{ margin: "5px 0 0 0", color: B.textSecondary }}>Saharanpur, Uttar Pradesh</p>
                    </div>
                </div>

                {/* Bill To & Delivery Address Section */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: 20, marginBottom: 25, padding: 16, background: "#F8FAFC", borderRadius: 8, border: `1px solid ${B.border}` }}>
                    <div>
                        <h3 style={{ margin: "0 0 8px 0", fontSize: 13, color: B.textSecondary, textTransform: "uppercase", letterSpacing: 0.5 }}>Bill To</h3>
                        <p style={{ margin: 0, fontWeight: 600, fontSize: 15 }}>{order.retailerId?.name || "Unknown Retailer"}</p>
                        <p style={{ margin: "4px 0 0 0", color: B.textSecondary, fontSize: 13 }}>{order.retailerId?.city || "Unknown City"}</p>
                        <p style={{ margin: "12px 0 0 0", color: B.textSecondary, fontSize: 13 }}>Status: <strong style={{ color: B.navy }}>{order.status}</strong></p>
                        <p style={{ margin: "4px 0 0 0", color: B.textSecondary, fontSize: 13 }}>Payment Mode: <strong>{order.paymentMode}</strong></p>
                    </div>

                    <div style={{ borderLeft: `1px solid ${B.border}`, paddingLeft: 20 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                            <h3 style={{ margin: 0, fontSize: 13, color: B.textSecondary, textTransform: "uppercase", letterSpacing: 0.5, display: "flex", alignItems: "center", gap: 6 }}>
                                <i className="ti ti-map-pin" style={{ color: "#16a34a" }} /> Delivery Address
                            </h3>
                            {formattedAddress && (
                                <button
                                    onClick={handleCopyAddress}
                                    type="button"
                                    className="no-print"
                                    style={{
                                        fontSize: 12,
                                        padding: "4px 10px",
                                        borderRadius: 6,
                                        border: `1px solid ${copied ? "#16a34a" : B.border}`,
                                        background: copied ? "#dcfce7" : B.white,
                                        color: copied ? "#15803d" : B.navy,
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 5,
                                        fontWeight: 500,
                                        transition: "all 0.2s ease"
                                    }}
                                    title="Copy delivery address for courier or dispatch team"
                                >
                                    <i className={copied ? "ti ti-check" : "ti ti-copy"} />
                                    {copied ? "Address Copied!" : "Copy Address"}
                                </button>
                            )}
                        </div>

                        {shipping ? (
                            <div style={{ fontSize: 13, lineHeight: 1.5, color: B.textPrimary }}>
                                <p style={{ margin: 0, fontWeight: 600, color: B.navyMid }}>📍 {shipping.shopName || order.retailerId?.name}</p>
                                <p style={{ margin: "2px 0 0 0" }}>{shipping.addressLine1}{shipping.addressLine2 ? `, ${shipping.addressLine2}` : ""}</p>
                                <p style={{ margin: "2px 0 0 0" }}>{shipping.city} - {shipping.pinCode}, {shipping.state}</p>
                                {shipping.deliveryPhone && (
                                    <p style={{ margin: "5px 0 0 0", color: B.textSecondary, display: "flex", alignItems: "center", gap: 5 }}>
                                        📞 <strong>{shipping.deliveryPhone}</strong>
                                    </p>
                                )}
                            </div>
                        ) : (
                            <p style={{ margin: 0, fontSize: 13, color: B.textSecondary, fontStyle: "italic" }}>
                                Direct delivery to registered premises ({order.retailerId?.city || "City"})
                            </p>
                        )}
                    </div>
                </div>

                {(() => {
                    const taxableSubtotal = order.items?.reduce((sum, item) => {
                        const qty = Number(item.qtyOrdered || item.qtySupplied || 1);
                        const rate = Number(item.rate || 0);
                        const discount = Number(item.discount || 0);
                        return sum + ((rate - discount) * qty);
                    }, 0) || 0;

                    const totalGst = order.items?.reduce((sum, item) => {
                        const qty = Number(item.qtyOrdered || item.qtySupplied || 1);
                        const rate = Number(item.rate || 0);
                        const discount = Number(item.discount || 0);
                        const taxable = (rate - discount) * qty;
                        const lineTotal = Number(item.lineTotal || 0);
                        if (lineTotal > taxable) {
                            return sum + (lineTotal - taxable);
                        }
                        const gstRate = (item.gstRate !== undefined && item.gstRate !== null && Number(item.gstRate) > 0)
                            ? Number(item.gstRate)
                            : (item.productId?.gstRate && Number(item.productId.gstRate) > 0
                                ? Number(item.productId.gstRate)
                                : getCategoryGstRate(item.productId?.category, item.productId?.tradeName));
                        return sum + (taxable * gstRate / 100);
                    }, 0) || 0;

                    const cgst = totalGst / 2;
                    const sgst = totalGst / 2;
                    const grandTotal = order.totalValue || (taxableSubtotal + totalGst);

                    return (
                        <>
                            <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 25 }}>
                                <thead>
                                    <tr style={{ borderBottom: `1px solid ${B.border}`, background: "#F8FAFC" }}>
                                        <th style={{ padding: "10px 12px", textAlign: "left", color: B.textSecondary, fontWeight: 600, fontSize: 12 }}>Product</th>
                                        <th style={{ padding: "10px 12px", textAlign: "left", color: B.textSecondary, fontWeight: 600, fontSize: 12 }}>Batch</th>
                                        <th style={{ padding: "10px 12px", textAlign: "right", color: B.textSecondary, fontWeight: 600, fontSize: 12 }}>Qty</th>
                                        <th style={{ padding: "10px 12px", textAlign: "right", color: B.textSecondary, fontWeight: 600, fontSize: 12 }}>Rate (₹)</th>
                                        <th style={{ padding: "10px 12px", textAlign: "center", color: B.textSecondary, fontWeight: 600, fontSize: 12 }}>GST</th>
                                        <th style={{ padding: "10px 12px", textAlign: "right", color: B.textSecondary, fontWeight: 600, fontSize: 12 }}>Amount (₹)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {order.items?.map((item, i) => {
                                        const qty = Number(item.qtyOrdered || item.qtySupplied || 1);
                                        const rate = Number(item.rate || 0);
                                        const discount = Number(item.discount || 0);
                                        const taxable = (rate - discount) * qty;
                                        const gstRate = (item.gstRate !== undefined && item.gstRate !== null && Number(item.gstRate) > 0)
                                            ? Number(item.gstRate)
                                            : (item.productId?.gstRate && Number(item.productId.gstRate) > 0
                                                ? Number(item.productId.gstRate)
                                                : (item.lineTotal && item.lineTotal > taxable
                                                    ? Math.round(((item.lineTotal - taxable) / taxable) * 100)
                                                    : getCategoryGstRate(item.productId?.category, item.productId?.tradeName)));
                                        const lineTotal = item.lineTotal || (taxable * (1 + gstRate / 100));

                                        return (
                                            <tr key={i} style={{ borderBottom: `1px solid ${B.border}` }}>
                                                <td style={{ padding: "12px 10px", fontWeight: 500, color: B.textPrimary }}>{item.productId?.tradeName || "Unknown"}</td>
                                                <td style={{ padding: "12px 10px", color: B.textSecondary, fontFamily: "monospace" }}>{item.batchId?.batchNo || "Unknown"}</td>
                                                <td style={{ padding: "12px 10px", textAlign: "right", fontWeight: 500 }}>{qty}</td>
                                                <td style={{ padding: "12px 10px", textAlign: "right", color: B.textSecondary }}>₹{rate.toFixed(2)}</td>
                                                <td style={{ padding: "12px 10px", textAlign: "center" }}>
                                                    <span style={{
                                                        fontSize: 11,
                                                        background: gstRate === 5 ? "#EFF6FF" : (gstRate === 18 ? "#F5F3FF" : "#F1F5F9"),
                                                        color: gstRate === 5 ? "#1D4ED8" : (gstRate === 18 ? "#6D28D9" : "#475569"),
                                                        padding: "2px 8px",
                                                        borderRadius: 4,
                                                        fontWeight: 600,
                                                        border: `1px solid ${gstRate === 5 ? "#DBEAFE" : (gstRate === 18 ? "#DDD6FE" : "#E2E8F0")}`
                                                    }}>
                                                        {gstRate}%
                                                    </span>
                                                </td>
                                                <td style={{ padding: "12px 10px", textAlign: "right", fontWeight: 600, color: B.navy }}>₹{lineTotal.toFixed(2)}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>

                            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
                                <div style={{ width: 350, background: "#F8FAFC", padding: "16px 20px", borderRadius: 8, border: `1px solid ${B.border}` }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: 13, color: B.textSecondary }}>
                                        <span>Subtotal (Taxable Amount)</span>
                                        <span style={{ fontWeight: 600, color: B.textPrimary }}>₹{taxableSubtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                    </div>
                                    <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: 13, color: B.textSecondary }}>
                                        <span>CGST (Central Tax)</span>
                                        <span style={{ fontWeight: 600, color: B.textPrimary }}>₹{cgst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                    </div>
                                    <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: 13, color: B.textSecondary }}>
                                        <span>SGST (State Tax)</span>
                                        <span style={{ fontWeight: 600, color: B.textPrimary }}>₹{sgst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                    </div>
                                    <div style={{ display: "flex", justifyContent: "space-between", padding: "12px 0 4px 0", borderTop: `2px solid ${B.border}`, fontWeight: "bold", fontSize: 18, color: B.navy }}>
                                        <span>Total (Incl. GST)</span>
                                        <span>₹{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                    </div>
                                </div>
                            </div>
                        </>
                    );
                })()}
            </div>
            
            <style dangerouslySetInnerHTML={{__html: `
                @media print {
                    body * { visibility: hidden; }
                    .print-modal-content, .print-modal-content * { visibility: visible; }
                    .print-modal-content { position: absolute; left: 0; top: 0; width: 100%; box-shadow: none; padding: 0; }
                    .no-print { display: none !important; }
                    .print-modal-overlay { background: none; position: absolute; padding: 0; display: block; overflow: visible; }
                }
            `}} />
        </div>
    );
}



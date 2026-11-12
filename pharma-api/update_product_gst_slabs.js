const mongoose = require('mongoose');
require('dotenv').config();
const Product = require('./models/Product');
const { getGstRate } = require('./utils/gst');

async function updateAllProductGstRates() {
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/pharma');
  console.log('Connected to MongoDB');

  const products = await Product.find({});
  console.log(`Found ${products.length} products to update.`);

  let updatedCount = 0;
  const ratesSummary = { 5: 0, 18: 0, other: 0 };

  for (const prod of products) {
    const calculatedRate = getGstRate(prod.category, prod.tradeName);
    prod.gstRate = calculatedRate;
    await prod.save();
    updatedCount++;

    if (calculatedRate === 5) ratesSummary[5]++;
    else if (calculatedRate === 18) ratesSummary[18]++;
    else ratesSummary.other++;
  }

  console.log(`Successfully updated ${updatedCount} products!`);
  console.log('GST Rate Breakdown:', ratesSummary);

  const verification = await Product.aggregate([
    { $group: { _id: { category: '$category', gstRate: '$gstRate' }, count: { $sum: 1 } } },
    { $sort: { '_id.category': 1 } }
  ]);
  console.log('Verification by Category & GST Rate:');
  verification.forEach(v => {
    console.log(`- Category: ${v._id.category.padEnd(25)} | GST: ${v._id.gstRate}% | Count: ${v.count}`);
  });

  await mongoose.disconnect();
  console.log('Disconnected cleanly.');
}

updateAllProductGstRates().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});

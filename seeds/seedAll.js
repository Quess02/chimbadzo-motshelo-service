require('dotenv').config();
const mongoose = require('mongoose');

const seedLoanees = require('./loanees.seed');
//const seedLoans = require('./loans.seed');
//const seedConsultants = require('./consultants.seed');

async function seedAll() {
    try {
        await mongoose.connect(process.env.DB_URL || 'mongodb://localhost:27017/loans', {
            useNewUrlParser: true,
            useUnifiedTopology: true
        });

        console.log('🔗 Connected to MongoDB...');
        // Run seeders sequentially
        await seedLoanees();
        //await seedLoans();

        console.log('\n🎉 All data seeded successfully!');
    } catch (error) {
        console.error('❌ Error seeding data:', error);
    } finally {
        await mongoose.connection.close();
    }
}

seedAll();

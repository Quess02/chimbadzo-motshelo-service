const Loanee = require('../model/loanee.model');

const loaneeSeeds = [
    {
        type: 'Individual',
        salutation: 'Mr.',
        firstname: 'John',
        lastname: 'Doe',
        idNo: '123456789',
        nationality: 'Botswana',
        gender: 'Male',
        consultant: 'Jane Smith',
        dateOfBirth: '1990-05-12',
        tel: '2673950000',
        cell: '26772000000',
        email: 'john.doe@example.com',
        status: 'Active',
        dateJoined: new Date(),
        marital: { status: 'Single', shared: false },
        physicalAddress: {
            addressType: 'Residential',
            address: 'Plot 12345, Block 9',
            location: 'Gaborone'
        },
        postalAddress: { postal: 'P.O Box 111', location: 'Gaborone' },
        nextOfKin: {
            salutation: 'Mrs.',
            firstname: 'Mary',
            lastname: 'Doe',
            idNo: '987654321',
            nationality: 'Botswana',
            cell: '26773000000',
            email: 'mary.doe@example.com'
        },
        employmentInfo: {
            employer: 'Cavista',
            position: 'Software Engineer',
            employmentType: 'Permanent',
            employmentDate: '2020-01-15',
            expiryDate: '2026-01-15',
            salary: 25000
        },
        documents: {
            consent: { path: null, name: null },
            identification: { path: null, name: null },
            financialStatement: { path: null, name: null },
            proofOfEmployment: { path: null, name: null }
        }
    }
];

module.exports = async function seedLoanees() {
    await Loanee.deleteMany({});
    await Loanee.insertMany(loaneeSeeds);
    console.log('✅ Loanees seeded successfully.');
};

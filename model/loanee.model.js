const mongoose = require("mongoose");
//const Loanee=require("./loanee.js");
/**
 * Loanee model
 */
const mongoosePaginate = require('mongoose-paginate-v2');

const Schema = mongoose.Schema;
const loaneeSchema = new Schema({
    loaneeId: {type: String},
    type: {type: String},
    salutation: {type: String},
    firstname: {type: String, required: false},
    lastname: {type: String, required: false},
    idNo: {type: String, required: false},
    nationality: {type: String},
    gender: {type: String},
    consultant: {type: String},
    dateOfbirth: {type: Date},
    tel: {type: String},
    cell: {type: String, required: false},
    email: {type: String, required: false},
    status: {type: String, default: "off"},
    dateJoined: {type: Date, required: false},
    marital: {
        type: Object({
            status: {type: String},
            shared: {type: String},

        })
    },
    physicalAddress: {
        type: Object({
            addressType: {type: String},
            address: {type: String},
            location: {type: String}
        })
    },
    postalAddress: {
        type: Object({
            postal: {type: String},
            location: {type: String}
        })
    },
    nextOfKin: {
        type: Object({
            salutation: {type: String},
            firstname: {type: String, required: false},
            lastname: {type: String, required: false},
            idNo: {type: String, required: false},
            cell: {type: String, required: false},
            nationality: {type: String},
            email: {type: String, required: false},
        })
    },
    employmentInfo: {
        type: Object({
            employer: {type: String},
            position: {type: String, required: false},
            employmentType: {type: String, required: false},
            employmentDate: {type: Date},
            expiryDate: {type: Date},
            salary: {type: Number},
        })
    },
    documents: {
        type: Object({
            consent: {
                type: Object({
                    path: String,
                    name: String
                })
            },
            identification: {
                type: Object({
                    path: String,
                    name: String
                })
            },
            financialStatement: {
                type: Object({
                    path: String,
                    name: String
                })
            },
            proofOfEmployment: {
                type: Object({
                    path: String,
                    name: String
                })
            },
            proofOfIncome: {
                type: Object({
                    path: String,
                    name: String
                })
            },
            others: {
                type: Array({
                    path: String,
                    name: String
                })
            },
        })
    },

}, {timestamps: true});
loaneeSchema.index({createdAt: -1})
// Add pagination plugin
loaneeSchema.plugin(mongoosePaginate);
loaneeSchema.pre('save', function (next) {
    if (!this.loaneeId) {
        this.loaneeId = JSON.stringify(this._id).substring(17, 25).toUpperCase();
    }
    next();
});
loaneeSchema.post('save', function (doc) {

});
module.exports = mongoose.model('Loanee', loaneeSchema);
    
   

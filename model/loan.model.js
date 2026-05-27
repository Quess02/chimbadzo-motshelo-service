const mongoose = require("mongoose");
const mongoosePaginate = require("mongoose-paginate-v2");
const {generateReferenceNumber} = require("../utils/commonFunctions");

const Schema = mongoose.Schema;
const loanSchema = new Schema({
    reference: {type: String},
    loanee: {type: String, required: true},
    loanType: {type: String, required:true},
    principal: {type: Number, required: true},
    loanRate: {type: Number, required: true,default: 0},
    fixedLatePenalty: {type: Number, default: 0},
    latePenaltyRate: {type: Number, default: 0},
    latePenaltyRec: {type: Number, default: 0},
    latePenaltyRecFreq: {type: Number, default: 0},
    gracePeriod: {type: Number, default: 0},
    gracePeriodGap: {type: Number, default: 0},
    amountDate: {type: Date, required: false},
    loanAmount: {type: Number, required: false},
    commission: {type: Number, default: 0},
    maturityGap: {type: Number, default: 0},
    maturityGapMult: {type: Number, default: 0},
    serviceFee: {type: Number, default: 0},
    insuranceFee: {type: Number, default: 0},

    dueDate: {type: Date},
    approvedAt: {type: Date},//approvedDate
    approvedBy: {type: String},
    status: {
        type: String,
        enum: ["OPEN","COMPLETED", "IN_PROCESSING", "APPROVED", "SUBMITTED", "OVERDUE", "REJECTED"],
        default: "OPEN"
    },
    state: {
        type: String,
        enum: ["NEW", "APPROVED", "SUBMITTED", "REJECTED"],
        default: "NEW"
    },
    periodicalAmounts: {
        type: Array({
            loanAmount: {type: Number},
            date: {type: Date}
        })
    },

    maturedLoans: {
        type: Array({
            loanDate: {type: Date, required: false},
            dueDate: {type: Date, required: false},
            loanAmount: {type: Number, required: false},
        })
    },
    loanPenalties: {
        type: Array({
            penaltyDate: {type: Date, required: false},
            penaltyAmount: {type: Number, required: false},
            balance: {type: Number, default: 0},
            description: {type: String}
        })
    },
    repaymentPlan: {
        type: Object({
            penaltyRate: {type: Number, default: 0},
            penaltyRateRec: {type: Number, default: 0},
            penaltyRateRecFreq: {type: Number, default: 0},
            fixedPenalty: {type: Number, default: 0},
            fixedPenaltyRec: {type: Number, default: 0},
            fixedPenaltyRecFreq: {type: Number, default: 0},
            repaymentCycle: {type: Number, default: 0},
            maxNoOfMonths: {type: Number, default: 0},
            gracePeriod: {type: Number, default: 0},
            gracePeriodMult: {type: Number, default: 0},
            paymentSchedule: {
                type: Array({
                    installment: {type: Number, default: 0},
                    dueDate: {type: Date},
                    balance: {type: Number, default: 0},
                    description: {type: String, default: "Repayment"},
                    fees: {type: Number, default: 0},
                    penalties: {
                        type: Array({
                            loanId: {type: String},
                            penaltyDate: {type: Date, required: false},
                            penaltyAmount: {type: Number, required: false},
                            description: {type: String},
                            balance: {type: Number, default: 0},
                            description: {type: String, default: `late lnst settlement penalty`},

                        })
                    },
                })
            }
        })
    },
}, {timestamps: true});
loanSchema.index({createdAt: -1});
loanSchema.plugin(mongoosePaginate);
loanSchema.pre('save', function (next) {
    if (!this.reference) {
        this.reference =generateReferenceNumber()
    }
    next()
});
loanSchema.post('save', function (doc) {

});
module.exports = mongoose.model('Loan', loanSchema);
    
   

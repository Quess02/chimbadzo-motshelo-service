const mongoose  = require("mongoose");
//const Loan=require("./loan.js");
/**
 * Loan model
 */
 
    const Schema=mongoose.Schema;
    var loanPaymentSchema= new Schema({
        paymentId:{type:String,required:false},
        scheduleId:{type:String},
        payer:{type:String},
        loanId:{type:String,required:false},
        paymentDate:{type:Date,required:false},
        payAmount:{type:Number,required:false},
        amountDue:{type:Number},
        balance:{type:Number},
        payMethod:{type:String},
        description:{type:String},
        breakdown:{type:Array({
            penalty:{type:Number,default:0},
            principal:{type:Number,default:0},
            fees:{type:Number,default:0}
        })},
    });
    loanPaymentSchema.pre('save',function(next){
        if(!this.paymentId){
            this.paymentId=JSON.stringify(this._id).substring(17,25).toUpperCase();
        }
        next();
    });
    loanPaymentSchema.post('save',function(doc){});
module.exports=mongoose.model('LoanPayment',loanPaymentSchema);
    
   

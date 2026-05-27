const mongoose  = require("mongoose");
//const Bank=require("./bank.js");
/**
 * Bank model
 */
 
    const Schema=mongoose.Schema;
    var bankSchema= new Schema({
        bankId:{type:String,required:false},
        bankName:{type:String,required:false},
        branchName:{type:String,required:false},
        branchCode:{type:String,required:false},
        
    });
    bankSchema.pre('save',function(next){
        if(!this.bankId){
            this.bankId=JSON.stringify(this._id).substring(17,25).toUpperCase();
        }
        next()
    });
    bankSchema.post('save',function(doc){  

    });
module.exports=mongoose.model('Bank',bankSchema);
    
   

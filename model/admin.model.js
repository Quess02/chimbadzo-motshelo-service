const mongoose  = require("mongoose");
//const Admin=require("./admin.js");
/**
 * Admin model
 */
 
    const Schema=mongoose.Schema;
    var adminSchema= new Schema({
        adminId:{type:String,required:false},
        balance:{type:Number,default:0,required:true},
        premium:{type:Number,default:200,required:true},
        defaultRate:{type:Number,default:0.3, required:true},
        defaultCommission:{type:Number,default:0.2},
        defaultMaturityGap:{type:Number,default:30},
        deposits:{type:Array({
            actioner:{type:String},
            depositDate:{type:Date, default:new Date()},
            amount:{type:Number},
            description:{type:String,default:"premium"}
        })},
       widthdrawals:{type:Array({
            actioner:{type:String},
            widthdrawalDate:{type:Date, default:new Date()},
            amount:{type:Number},
            description:{type:String,default:"loan"}

        })}
    });
    adminSchema.pre('save',function(next){
        if(!this.adminId){
            this.adminId=JSON.stringify(this._id).substring(17,25).toUpperCase();
        }
        next()
    });
    adminSchema.post('save',function(doc){  

    });
module.exports=mongoose.model('Admin',adminSchema);
    
   

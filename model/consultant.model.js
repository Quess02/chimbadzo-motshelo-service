const mongoose  = require("mongoose");
//const Loanee=require("./loanee.js");
/**
 * Loanee model
 */
 
    const Schema=mongoose.Schema;
    var loaneeSchema= new Schema({
        loaneeNo:{type:Number,required:true},
        firstname:{type:String,required:true},
        lastname:{type:String,required:true},
        address:{type:String,required:false},
        idNo:{type:String,required:true},
        tel:{type:String},
        cell:{type:String,required:true},
        email:{type:String,required:true},
        status:{
            type:String,
            default:"off"
        },
        dateJoined:{type:Date,required:true},
    });
    loaneeSchema.pre('save',function(next){
        next();
    });
    loaneeSchema.post('save',function(doc){  

    });
module.exports=mongoose.model('Loanee',loaneeSchema);
    
   

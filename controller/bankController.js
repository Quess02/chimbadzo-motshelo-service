const BanksModel = require("../model/bank.model");
class BanksController{
  async addNewBank(req, res, BankModel) 
  {
    const bank={ 
            balance:req.body.balance,
            bankRate:req.body.rate,
            commission:req.body.commission,
            maturityGap:req.body.gap
    }
    var newBank = new BankModel(bank);
    const savedBank= await newBank.save();
    res.status(200).send({
      message: "Bank added successfully",
      success: true,
      quotation: savedBank,
    });
 
  }
  async getAllBanksFilter(req,res){
    //challenge: getting today loans made after 00:00:00 ...??
    let query={}
    let code=req.query.code
    let name=req.query.name
    let branch=req.query.branch
    let bankId=req.query.bankId

    if(code){
      query.code={'branchCode':code}
    }
    //amount
    if(name){
      query.bankName={'bankName':name}
    }
    if(branch){
      query.bankName={'branchName':branch}
    }
    if(bankId){
      query.bankId={'bankId':bankId}
    }
    //console.log(query)

    let loans=await BanksModel.find(query);
    return {loans}
    //res.send({loans});

  }
  async getAllBanks(req, res) {
    try {
      const banks = await this.getAllBanksFilter(req,res);
      if (!banks) {
        return res.status(404).send('Banks not found');
      }
      return banks 
    } catch (error) {
      console.error(error);
      res.status(500);
    }
  }
  
  
}
module.exports= BanksController
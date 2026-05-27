const express=require('express')
const LoaneeRouter=express.Router()
const path=require('path')
//Controllers
const LoaneeController=require('../controller/loaneeController')
const loanee=new LoaneeController()
//Models
const loaneeModel=require('../model/loanee.model')
//Static file
LoaneeRouter.use(express.static(path.join(__dirname, '../public')));

LoaneeRouter.get('/new',loanee.getLoanee)

LoaneeRouter.get('',async (req,res,next)=>{
    try {
        //let loanees=await loanee.getAllLoanees(req,res,loaneeModel)
        //loanee.generateLoaneeList(req,res,loanees)
        //loanee.getLoanees(req,res,loaneeModel)
        res.render('pages/loanees')
    } catch (error) {
        console.log(error);
    }
})
//View all loans
LoaneeRouter.get('/viewList',async(req,res,next)=>{
    try {
        await loanee.loaneesList(req,res,loaneeModel) 
    } catch (error) {
        console.log(error);
    }
})
LoaneeRouter.get('/:name', async (req, res, next) => {
    try {
      await loanee.getLoaneeByName(req, res, loaneeModel, req.params.name);
    } catch (error) {
      console.log(error);
      res.status(500).send('Internal Server Error');
    }
  });


  const multer=require('multer')
  const storage = multer.diskStorage({
    destination: (req, file, cb) => { cb(null, 'public/pdf/');},
    filename: (req, file, cb) => {cb(null, Date.now()+"_"+file.originalname);},
  });
  const upload=multer({storage:storage})
 

LoaneeRouter.post('/add', upload.fields([
    {name:'proofOfIncome',maxCount:1},
    {name:'confirmEmployment',maxCount:1},
    {name:'identity',maxCount:1},
    {name:'consent',maxCount:1}
  ]),(req,res)=>{
    try {

        loanee.addNewLoanee(req,res,loaneeModel)
    } catch (error) {
        console.error(error)
    }
})
LoaneeRouter.get('/:id',(req,res,next)=>{
    try {
        loanee.viewLoaneeById(req,res,loaneeModel)
    } catch (error) {
        console.log(error);
    }
})


LoaneeRouter.get('/edit_status/:id',(req,res)=>{
    try {
        if(req.xhr||req.accepts('json,html')==='json'){
           
            try {
                loanee.setLoaneeStatus(req,res,loaneeModel)
            } catch (error) {
                console.error(error)
            }
            }else{
                res.json({failure:'fail'});
            }
    } catch (error) {
        console.log(error);
    } 
})
LoaneeRouter.get('/loaneeCount',(req,res)=>{
    try {
        loanee.loaneesCount(req,res,loaneeModel)
    } catch (error) {
        console.error(error,'from the router System')
    }
})
module.exports= LoaneeRouter;
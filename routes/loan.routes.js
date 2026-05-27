const express=require('express')
const LoanRouter=express.Router()
const path=require('path')
//Controllers
const LoanController=require('../controller/loansController')

const LoaneeController=require('../controller/loaneeController')
const AdminController = require('../controller/adminController')

const LoanPaymentsController = require('../controller/loanPaymentsController')
LoanPaymentsCtrl=new LoanPaymentsController()
//Models
const loanModel=require('../model/loan.model')
const adminModel=require('../model/admin.model')
const loaneeModel=require('../model/loanee.model')
const paymentModel=require('../model/loanPayment.model')

const multer = require('multer');
const {applyLoan, approveLoan} = require("../controller/loansController");

//Static file
LoanRouter.use(express.static(path.join(__dirname, '../public')));
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'public/pdf/'); // Files will be uploaded to the 'uploads' directory
    },
    filename: (req, file, cb) => {
        cb(null, file.originalname);
    },
});

const upload = multer({ storage });


LoanRouter.post('/',applyLoan)
LoanRouter.put('/:id',approveLoan)






/*//single loan
LoanRouter.post('/update',upload.single('file'),(req,res,next)=>{
    try {
        //loan.viewLoanById(req,res,next,loanModel)
        //loan.matureLoan(req,res,loanModel)

        // Set up Multer for file uploads

        console.log(req.file)
    } catch (error) {
        console.log(error);
    }
})

//post new loan
LoanRouter.post('/add',(req,res)=>{
    try {
        loan.addNewLoan(req,res,loanModel,adminModel,account)
    } catch (error) {
        console.error(error)
    }
})

//edit loan
LoanRouter.get('/edit_status/:id',(req,res)=>{
    try {
        if(req.xhr||req.accepts('json,html')==='json'){

            try {
                loan.setLoanStatus(res,req,loanModel)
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
//loan statement
LoanRouter.get('/statement',(req,res)=>{
    try {
        loan.generateLoanDebitNote(req,res,loaneeModel,loanModel,req.query.loaneeId)
    } catch (error) {
        console.error(error)
    }
})*/

/*//View all loans
LoanRouter.get('',async(req,res,next)=>{
    try {
        res.render("pages/loans")
        //let loans=await loan.getAllLoans(req,res,loanModel,{})
        //await loan.generateLoansList(req,res,loans,loaneeModel)
        //loan.viewAllLoans(req,res,loanModel)

    } catch (error) {
        console.log(error);
    }
})
//View all loans
LoanRouter.get('/viewList',async(req,res,next)=>{
    try {
        await loan.loanList(req,res,loanModel,loanee,loaneeModel)
    } catch (error) {
        console.log(error);
    }
})
//View all loans
LoanRouter.get('/view',async(req,res,next)=>{
    try {
        let loanObj =await loan.getLoan(loanModel,paymentModel,req.query.loanId)
        let loanBalance=await LoanPaymentsCtrl.paymentDetails(req.query.loanId)
        console.log(loanBalance)
      
        let loanCont=loan
        res.render('pages/viewLoanDetails',{loanObj,loanCont,loanBalance})
    } catch (error) {
        console.log(error);
    }
})
//add new loan
LoanRouter.get('/new',(req,res)=>{
    try {
    res.render('pages/createNewLoan')

    } catch (error) {
        console.error(error)
    }
})*/





module.exports= LoanRouter;
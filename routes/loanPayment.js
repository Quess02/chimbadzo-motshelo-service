const express=require('express')
const LoanPaymentRouter=express.Router()
const path=require('path')
//Controllers
const LoanPaymentController=require('../controller/loanPaymentsController')
const loanPayment=new LoanPaymentController()

const LoansController = require('../controller/loansController')
const LoanCtrl=new LoansController
//Models
const loanPaymentModel=require('../model/loanPayment.model')
const loanModel = require('../model/loan.model')
const loaneeModel = require('../model/loanee.model')

//Static file
LoanPaymentRouter.use(express.static(path.join(__dirname, '../public')));

//View all loanPayments
LoanPaymentRouter.get('',(req,res,next)=>{
    try {
        loanPayment.generateStatement(req,res,loaneeModel,loanPaymentModel,loanModel)
        //loanPayment.viewAllLoanPayments(req,res,loanPaymentModel)

    } catch (error) {
        console.log(error);
    }
})
//add new loanPayment
LoanPaymentRouter.post('/add',(req,res)=>{
    try {
        loanPayment.payLoan(req,res,LoanCtrl)
    } catch (error) {
        console.error(error)
    }
})


//post new loanPayment
LoanPaymentRouter.get('/new',async (req,res)=>{
    try {
        let paymentDetails=await loanPayment.paymentDetails(req.query.loanId)
        res.render('pages/newPayment',{paymentDetails});
    } catch (error) {
        console.error(error)
    }
})

//edit loanPayment
LoanPaymentRouter.get('/edit_status/:id',(req,res)=>{
    try {
        if(req.xhr||req.accepts('json,html')==='json'){
           
            try {
                loanPayment.setLoanPaymentStatus(res,req,loanPaymentModel)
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
LoanPaymentRouter.get('/statement',(req,res)=>{
    try {
        loanPayment.generateStatement(req,res,loaneeModel,loanPaymentModel,loanModel)
    } catch (error) {
        console.error(error)
    }
})

module.exports= LoanPaymentRouter;
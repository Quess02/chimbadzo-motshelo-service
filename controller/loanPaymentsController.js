const loanPaymentModel = require('../model/loanPayment.model')
const loanCtrl = require('./loansController')
class LoanPaymentsController{
  async payInSchedule(loan,amountDue,payAmount,payMethod,payer){
    let amtPaid=Number(payAmount)
    let schedule=loan.repaymentPlan.paymentSchedule
    let date=new Date()
    let i=0
    let penalties=schedule.penalties
    let j=0
    let penLen=(penalties)?penalties.length:0
    let loanPenLen=(loan.loanPenalties)?loan.loanPenalties.length:0
    let y=0
    let balance=Number(amountDue)
    let penalty=0
    let insPay=0
    let paymentObj={
      scheduleId:schedule._id,
      loanId:loan.loanId,
      payer:payer,
      paymentDate:date,
      payAmount:amtPaid,
      payMethod:payMethod,
      amountDue:amountDue,
      balance:balance,
      description:`loan pmt`,
      breakdown:[]
    }
    //pay installment
    while(payAmount>0 && i<schedule.length){
      let ins= schedule[i].balance;
      if(ins>0){
        if(ins<=payAmount){
          //pay installment
          payAmount-=ins; balance-=ins; insPay+=ins
          loan.loanAmount-=ins
          loan.repaymentPlan.paymentSchedule[i].balance-=ins;
        }
        else{
          loan.repaymentPlan.paymentSchedule[i].balance-=payAmount
          balance-=payAmount; ins+=payAmount; payAmount-=payAmount
          loan.loanAmount-=payAmount

        }
        //console.log(payAmount,balance,penalty)

      }

      //pay late repayment penalties
      while(payAmount>0 && j<penLen){
          let bal= penalties[j].balance; 
          if (bal>0){
            if(payAmount>=bal){
              payAmount-=bal; balance-=bal; penalty+=bal
              loan.repaymentPlan.paymentSchedule[i].penalties[j].balance-=bal
            }
            //unable to clear the balance
            else{
              loan.repaymentPlan.paymentSchedule[i].penalties[j].balance-=payAmount
              balance-=payAmount; penalty+=payAmount; payAmount-=payAmount

            }
            console.log(payAmount,balance,penalty,12345)

          }
          j=j+1
      }
      i=i+1;
    }
    //pay late maturity penalties
    if(payAmount>0){
      while(payAmount>0 && y<loanPenLen){
        //console.log(loan.loanPenalties)
        let bal= loan.loanPenalties[y].balance;
        if(payAmount>=bal){
          loan.loanPenalties[y].balance-=bal;
          payAmount-=bal; balance-=bal; penalty+=bal

        }
        //unable to clear the balance
        else{
          loan.loanPenalties[y].balance-=payAmount;
          balance-=payAmount; penalty+=payAmount;  payAmount-=payAmount
        } 
        y=y+1
      }
    }
    await loan.save()
    paymentObj.balance=balance
    paymentObj.breakdown.push({
      penalty:penalty,
      principal:insPay,
      fees:0
    })
    let payObj=new loanPaymentModel(paymentObj)
   
    return await  payObj.save()
  }
  async payLoan(req, res,loanCtrl){   
    let loan=await loanCtrl.getLoanById(req.body.loanId)
    if(loan){
      let loanPenalties= await loanCtrl.calculateTotalPenalties({loanId:loan.loanId})
      let repayPenalties=await loanCtrl.calculateTotalRepaymentPenalties({loanId:loan.loanId})
      let loaneeId=loan.loaneeId
      //let loanee=await LoaneeModel.findOne({loaneeId:`${loaneeId}`})
      let payAmount=req.body.payAmount
      let amountDue=loanPenalties.balance+repayPenalties.balance+repayPenalties.installmentBalance
      let loanAmount=loanPenalties.totalPenalties+repayPenalties.totalPenalties+loan.principal+(loan.principal*loan.loanRate)+loan.serviceFee+loan.insuranceFee

      //console.log(loaneeId,loanee)
      if(payAmount>0 && payAmount<=loanAmount){
          let savedLoanPayment=await this.payInSchedule(loan,amountDue,payAmount,req.body.payMethod,req.body.payer)
        
          if (savedLoanPayment) {
              res.status(200).send({
                message: "LoanPayment added successfully",
                success: true,
              });
          }
          else{
            res.status(400).send({
              message: "Loan Payment failed",
              success: false,
            });
          }
      }
    } 
  }
  async paymentDetails(query){
    let charges=0
    let loan=await loanCtrl.getLoanById(query)
    let borrower=""
    let loanId=""
    let inceptionDate=""
    let dueDate=""
    let principal=0
    let interest=0
    let fees=0
    let amountDue=0 
    let loanBalance=0
    if(loan){
      borrower=loan.loaneeId,
      loanId=loan.loanId
      let amt=loanCtrl.calculateAmount(loan.loanAmount,loan.loanRate)
      interest=amt.interest
      let penalties=await loanCtrl.calculateTotalPenalties({loanId:loanId})
      let repayPenalty=await loanCtrl.calculateTotalRepaymentPenalties ({loanId:loanId})
      charges=loanCtrl.formatCurrency(penalties.balance+repayPenalty.balance+Number(interest))
     
      inceptionDate=loanCtrl.formatDate(loan.inceptionDate)
      dueDate=loanCtrl.formatDate(loan.loanDueDate)
      fees=loanCtrl.formatCurrency(loan.serviceFee+loan.insuranceFee),
      principal=amt.loanAmount
      amountDue=await loanCtrl.getAmountDue({loanId:loanId})
     // console.log(amountDue)
      amountDue=loanCtrl.formatCurrency(amountDue)
      loanBalance=loanCtrl.formatCurrency(repayPenalty.installmentBalance+repayPenalty.balance+penalties.balance)

    }
    return{borrower,charges,principal,loanBalance,inceptionDate,amountDue,dueDate,loanId,interest,fees}
  }
  async addLatePaymentPenalty(loanId,LoanModel,LoanController){
    let loan=await LoanModel.findOne({loanId:loanId})
    if(loan){
      let penaltyDueDate=new Date(loan.repaymentPlan.dueDate)
      //add grace 
      let grace=loan.repaymentPlan.gracePeriod
      let penaltyDate=LoanController.calDueDate(grace,penaltyDueDate)
      if(new Date() > penaltyDate){
        if(grace>0)loan.loanStatus='grace period';
        let penalty=0
        let aftPenalty=0
        if (loan.repaymentPlan.penaltyRate) {
          penalty=loan.repaymentPlan.penaltyRate*loan.repaymentPlan.installment
        } else {
          penalty=loan.repaymentPlan.fixedPenalty
        }
        //only charge a certain pecentage of installment or fixed amount added to installment
        aftPenalty=penalty+loan.loanAmount 
        let description=`late pmt penalty @${penalty} `
        const loanPenalties={ 
          loanId:loan.loanId,   
          penaltyDate:loan.dueDate,
          dueAmount:aftPenalty,
          penaltyAmount:penalty,
          description:description    
        }
        //update loan amount date for the purpose of creating an account statement
        //loan['amountDate']=loanPayment.paymentDate;
        loan.loanPenalties.push(loanPenalties)
        const savedLoanPenalty=await loan.save();
      }
    } 
  }
  async viewAllLoanPayments(req, res, LoanPaymentsModel) {
    try {
      const loanPayments = await LoanPaymentsModel.find();
      if (!loanPayments) {
        return res.status(404).send('LoanPayments not found');
      }
      //console.log(loanPayments)
      res.status(200).json({ loanPayments });
    } catch (error) {
      console.error(error);
      res.status(500);
    }
  }
  async getLoaneeStatement(req,res,loaneeModel,LoanPaymentModel,LoanModel){
    let loaneeId=req.query.loaneeId
    let loanId=req.query.loanId
    var loanee=await loaneeModel.findOne({loaneeId:`${loaneeId}`})
    let loans=[]
    let repayPenalties=[]
    var payments=new Array()
    if(loanee){
      loans=await LoanModel.find({loaneeId:`${loaneeId}`,loanId:`${loanId}`})
      //console.log(loans,loaneeId)
      if (loans) {
        for (let i = 0; i < loans.length; i++) {
          let loan = loans[i];
          repayPenalties=loanCtrl.calculateTotalRepaymentPenalties({loanId:loan.loanId})
          repayPenalties=repayPenalties.penalties
          let payment=await LoanPaymentModel.find({loanId:loan.loanId})
          for (let y = 0; y < payment.length; y++) {
            const el = payment[y];
            payments.push(el)
          }
         
        }
       
      }else{

      }
    }else{

    }
    return{loanee,loans,payments,repayPenalties}
  }
  
  async combineLoansAndPayments(loans,payments,repayPenalties){
    let combinedArr=new Array()
    //For loans
    for (let i = 0; i < loans.length; i++) {
      const loanObj = loans[i];   
      let amount=loanObj.principal+((loanObj.loanRate/100)*loanObj.principal)
      let description=(loanObj.description)?loanObj.description:'principal & interest'
      //console.log("loan amount "+loanAmounts)
      let newObj={
        loanId:loanObj.loanId,
        date:loanObj.inceptionDate,
        amount:amount,
        description:description,
        isLoan:true,
        loaneeId:loanObj.loaneeId
      }
      combinedArr.push(newObj)
       //maturity loans
       let maturityPenalties=loanObj.loanPenalties
       if(maturityPenalties){
        for (let i = 0; i < maturityPenalties.length; i++) {
          const pen = maturityPenalties[i];   
          let newObj={
            loanId:loanObj.loanId,
            date:pen.penaltyDate,
            amount:pen.penaltyAmount,
            description:pen.description,
            isLoan:true,
            loaneeId:loanObj.loaneeId
          }
          combinedArr.push(newObj)
        }
       }
     
    }
   
     //repay penalties
     if(repayPenalties){
      for (let i = 0; i < repayPenalties.length; i++) {
        const pen = maturityPenalties[i];   
        let newObj={
          loanId:(pen.loanId)?pen.loanId:"",
          date:pen.penaltyDate,
          amount:penaltyAmount,
          description:pen.description,
          isLoan:true,
          //loaneeId:loanObj.loaneeId
        }
        combinedArr.push(newObj)
      }
     }
   
    //payments
    for (let i = 0; i < payments.length; i++) {
      const paymentObj = payments[i];
      let description=""
      if(paymentObj.description)description=paymentObj.description
      let newObj={
        loanId:paymentObj.loanId,
        date:paymentObj.paymentDate,
        amount:paymentObj.payAmount,
        description:description,
        isLoan:false,
      }
      combinedArr.push(newObj)
    }
    //console.log(typeof combinedArr , combinedArr)
    const sortedArr = combinedArr.sort((a, b) => new Date(a.date) - new Date(b.date));
    //console.log(sortedArr);
    return sortedArr
  }
 /*----------------------------------------------------
    GENERATE PDF REPORTS 
  -----------------------------------------------------*/
  //
 async modifyStatementTemplate(template,req,res,loaneeModel,LoanPaymentModel,LoanModel) {
    const moment=require('moment')
    const cheerio = require('cheerio');
    const $ = cheerio.load(template);

    // Modify elements by ID
    //$('#companyName').text(company.companyName);
    //$('#companyAddress').text("Plot No: "+company.physicalAddress+", "+company.location+", "+company.town);
    //$('#companyContact').text("Cell: "+company.cellOne+", Tel: "+company.tel+", Fax: "+company.fax);
    //$('#companyEmail').text("Email: "+company.email); 
    //$('#dateToday').text("Date: "+moment(new Date()).format('DD-MM-YYYY'));
    //console.log(loans)
    let statement=await this.getLoaneeStatement(req,res,loaneeModel,LoanPaymentModel,LoanModel)
    //console.log( statement)
    let loans=statement.loans
    let loane=statement.loanee
    let payments=statement.payments
    let repayPenalties=statement.repayPenalties
   
    let combinedArr=await this.combineLoansAndPayments(loans,payments,repayPenalties)

    console.log(statement)   

    let tRow=""
    var totalPaid=0
    var totalLoanAmount=0
    var totalBalance=0
    for (let i = 0; i < combinedArr.length; i++) {
        let loan= combinedArr[i];
        // Round the totalDue to two decimal places
        // totalDue = parseFloat(totalDue).toFixed(2);
        $('#loanee').text(loane.firstname + " "+loane.lastname )
        $('#cell').text("Cell: (+267) "+ loane.cell)
        $('#email').text("Email: "+ loane.email)
       
        let loanAmount=loan.amount
        if(loan.isLoan){
          totalLoanAmount+=loanAmount
          totalBalance+=loanAmount
          tRow+=`
          <tr class="text-gray-900 border-b text-xs " >
              <td  id="subtotal" class="px-4 whitespace-nowrap">${loan.loanId}</td>
              <td  id="subtotal" class="px-4 whitespace-nowrap">${loan.description}</td>
              <td  id="subtotal" class="px-4 whitespace-nowrap">${moment(loan.date).format('DD-MM-YYYY')}</td>
              <td  id="subtotal" class="px-4 text-right whitespace-nowrap">${
                parseFloat(loanAmount.toFixed(2)).toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                })
              }</td>
              <td  id="subtotal" class="px-4 text-right whitespace-nowrap"></td>
              <td  id="subtotal" class="px-4 text-right whitespace-nowrap">${
                parseFloat(totalBalance.toFixed(2)).toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                })
              }</td>                
              </td>
          </tr>
      ` 
        }else{
          totalPaid+=loanAmount
          totalBalance-=loanAmount

          tRow+=`
          <tr class="text-gray-900 border-b text-xs " >
              <td  id="subtotal" class="px-4 whitespace-nowrap">${loan.loanId}</td>
              <td  id="subtotal" class="px-4 whitespace-nowrap">${loan.description}</td>
              <td  id="subtotal" class="px-4 whitespace-nowrap">${moment(loan.date).format('DD-MM-YYYY')}</td>
              <td  id="subtotal" class="px-4 text-right whitespace-nowrap"></td>
              <td  id="subtotal" class="px-4 text-right whitespace-nowrap">${
                parseFloat(loanAmount.toFixed(2)).toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                })
              }</td>
              <td  id="subtotal" class="px-4 text-right whitespace-nowrap">${
                parseFloat(totalBalance.toFixed(2)).toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                })
              }</td>                
              </td>
          </tr>
      ` 
        }
      
      console.log(loans)   
    }
  
   
    
    $('#totalDues').text(
      parseFloat(totalLoanAmount.toFixed(2)).toLocaleString("en-US", {
        minimumFractionDigits: 2,
      })
    )
    $('#totalBalance').text (
      parseFloat(totalBalance.toFixed(2)).toLocaleString("en-US", {
        minimumFractionDigits: 2,
      })
    )
    $('#totalCredits').text(
        parseFloat(totalPaid.toFixed(2)).toLocaleString("en-US", {
          minimumFractionDigits: 2,
        })
     )
    $('#statement').html(tRow)
   // console.log( typeof $.html(),11)
    return $.html();
  }
  //
  async generateStatement(req,res,loaneeModel,LoanPaymentModel,LoanModel) {
      try {
        var pdf = require('html-pdf');
        var fs = require('fs');
        var path = require('path');
        
        const templatePath = path.join(__dirname, '../views/components/reports/statementTemplate.ejs');
        const html = fs.readFileSync(templatePath, 'utf8');
        var options = { 
          format: 'A4',
          orientation:'Portrait',
          //base: "http://localhost:3000/img/",
      };
        //var quote=await this.getQuotationDetails(req,res,id,QuotationModel)
      // const customer = await CustomerModel.findOne({ name:`${quote.customer}` });
      // const company = await SetupModel.findOne({});
      // const companyDetails=company.companyDetails
        var template =await this.modifyStatementTemplate(html,req,res,loaneeModel,LoanPaymentModel,LoanModel);
        //console.log(template,12)
        pdf.create(template, options).toFile('./public/pdf/statement.pdf', function (err, result) {
          if (err) {
            console.error(err);
            return res.status(500).send('Failed to generate loan');
          } else {
              //console.log(result); // { filename: '/app/businesscard.pdf' }
              let filePath = path.join(__dirname, '../public/pdf/statement.pdf');
              //res.status(200).send({success:true})  
              //console.log(filePath)
              return res.download(filePath);
          }
        });
      } catch (error) {
        console.error(error);
        return res.status(500).send('Server error');
      }
  }



}
module.exports= LoanPaymentsController
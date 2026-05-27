const loanModel = require('../model/loan.model');
const loaneeModel = require('../model/loanee.model');
const {setDefaultValue} = require("../utils/commonFunctions");
const {calculateDueDate, loanSchedule} = require("../utils/loanFunctions");
const {ApplicationStatus} = require("../utils/enums");

exports.applyLoan=async(req, res)=> {
    try {
        let loanRate = Number(req.body.loanRate);
        let principal = Number(req.body.loanAmt);
        let loanAmt =
            principal +
            (principal * (loanRate / 100)) +
            Number(setDefaultValue(req.body.serviceFee, 0));

        let penaltyRate = 0;
        let fixedPenalty = 0;
        let gapMult = Number(req.body.gapMult);
        let gap = Number(req.body.gap) * gapMult;
        let loanDate = new Date(req.body.loanDate);
        if (req.body.penaltyRate) penaltyRate = req.body.penaltyRate;
        if (req.body.fixedPenalty) fixedPenalty = req.body.fixedPenalty;

        const loan = {
            loanee: req.body.loanee,
            loanType: req.body.loanType,
            inceptionDate: loanDate,
            principal: principal,
            loanAmount: loanAmt,
            loanRate: loanRate,
            fixedLatePenalty: setDefaultValue(req.body.fixedInterestPenalty, 0),
            latePenaltyRate: setDefaultValue(req.body.latePenaltyRate, 0),
            latePenaltyRec: setDefaultValue(req.body.fixedInterestPenaltyRec, 1),
            latePenaltyRecFreq: setDefaultValue(req.body.fixedInterestPenaltyRecFreq, 1),
            gracePeriod: setDefaultValue(req.body.gracePeriodMaturity, 0),
            gracePeriodGap: setDefaultValue(req.body.gracePeriodMaturityGap, 0),
            commission: setDefaultValue(req.body.commission, 0),
            maturityGap: gap,
            maturityGapMult: gapMult,
            serviceFee: setDefaultValue(req.body.serviceFee, 0),
            insuranceFee: setDefaultValue(req.body.insuranceFee, 0),

            repaymentPlan: {
                penaltyRate: setDefaultValue(penaltyRate, 0),
                penaltyRateRec: setDefaultValue(req.body.penaltyRateRec, 0),
                penaltyRateRecFreq: setDefaultValue(req.body.penaltyRateRecFreq, 0),
                fixedPenalty: setDefaultValue(fixedPenalty, 0),
                fixedPenaltyRec: setDefaultValue(req.body.fixedPenaltyRec, 0),
                fixedPenaltyRecFreq: setDefaultValue(req.body.fixedPenaltyRecFreq, 0),
                repaymentCycle: setDefaultValue(req.body.repaymentCycle, 1),
                maxNoOfMonths: setDefaultValue(Number(req.body.gap), 0),
                gracePeriod: setDefaultValue(Number(req.body.gracePeriod), 0),
                gracePeriodMult: setDefaultValue(Number(req.body.gracePeriodMult), 0)
            }
        };
        const newLoan = new loanModel(loan);
        const savedLoan = await newLoan.save();

        if (savedLoan) {
            return res.status(200).json({
                success: true,
                message: 'Loan successfully',
                data: savedLoan
            });
        } else {
            return res.status(400).json({
                success: false,
                message: 'Failed save loan'
            });
        }
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Internal Server Error',
            error: error.message
        });
    }
}
exports.approveLoan=async(req, res)=> {
    try {
        const id = req.params.id;
        const loan = await loanModel.findById(id);
        if (!loan) {
            return res.status(404).json({message: 'Loan not found', success: false});
        }
        if (loan.status !== 'OPEN') {
            return res.status(400).json({message: 'Loan cannot be approved', success: false});
        }

        loan.approvedAt = new Date();
        loan.dueDate = calculateDueDate(loan.maturityGap, loan.approvedAt);
        loan.loanAmout=loan.approvedAt;
        loan.status = ApplicationStatus.APPROVED;

        //Add Loan Repayment schedule
        await loanSchedule(loan)
        const savedLoan = await loan.save();
        if (savedLoan) {
            //let cashout = await Account.cashout(req, res, AdminModel)
            res.status(200).json({
                message: "loan approved",
                success: true,
                data: savedLoan
            });
        } else {
            res.status(400).json({
                message: "loan approval failed",
                success: true
            });

        }
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Internal Server Error',
            error: error.message
        });
    }
}
exports.matureLoan = async () => {
    try {
        const dateToday = new Date();
        // Fetch all loans due before today and not yet matured
        const loans = await loanModel.find({
            dueDate: { $lt: dateToday },
            loanAmount: { $gt: 0 },
            maturedLoans: { $size: 0 },
        });

        if (loans.length === 0) {
            return { success: true, message: 'No loans to mature today', data: [] };
        }

        for (const loan of loans) {
            const afterGracePeriod = calculateDueDate(
                loan.gracePeriod * loan.gracePeriodGap,
                loan.dueDate
            );

            if (afterGracePeriod < dateToday) {
                // Loan passed grace period → mark overdue
                loan.amountDate = afterGracePeriod;
                loan.status = ApplicationStatus.OVERDUE;
                loan.dueDate = afterGracePeriod;

                loan.maturedLoans.push({
                    loanDate: loan.approvedAt,
                    dueDate: loan.amountDate,
                    loanAmount: loan.loanAmount,
                });
            } else {
                // Still within grace period
                loan.dueDate = afterGracePeriod;
                loan.status = ApplicationStatus.GRACE_PERIOD;
            }

            await loan.save();
        }
        return { success: true, message: 'Loans matured successfully', data: loans };
    } catch (error) {
        return { success: false, message: 'Error maturing loans', error: error.message };
    }
};
exports.addMaturityPenalty = async () => {
    try {
        const dateToday = new Date();
        // Fetch overdue loans
        const loans = await loanModel.find({
            dueDate: { $lt: dateToday },
            status: ApplicationStatus.OVERDUE
        });

        if (loans.length === 0) {
            return { success: true, message: 'No overdue loans for penalty processing', data: [] };
        }

        for (const loan of loans) {
            const gap = loan.latePenaltyRec * loan.latePenaltyRecFreq;
            const penalty = loan.fixedLatePenalty;
            const maxPenaltyDate = calculateDueDate(2, loan.dueDate); // max allowed penalty window
            // Advance the loan timeline
            loan.loanDate = loan.dueDate;
            loan.dueDate = calculateDueDate(gap, loan.dueDate);

            // Apply penalty if still within window
            if (maxPenaltyDate >= loan.dueDate) {
                loan.loanPenalties.push({
                    penaltyDate: loan.dueDate,
                    balance: penalty,
                    penaltyAmount: penalty,
                    description: 'Maturity penalty'
                });

                await loan.save();
            }
        }
        return { success: true, message: 'Maturity penalties processed successfully', data: loans };
    } catch (error) {
        return { success: false, message: 'Error processing maturity penalties', error: error.message };
    }
};

/*
class LoansController {



    async addNewLoan(req, res, LoanModel, AdminModel, Account) {
        let loanRate = Number(req.body.loanRate)
        let principal = Number(req.body.loanAmt)
        let loanAmt = principal + (principal * (loanRate / 100)) + Number(setDefaultValue(req.body.serviceFee, 0))
        let penaltyRate = 0
        let fixedPenalty = 0
        let gapMult = Number(req.body.gapMult)
        let gap = Number(req.body.gap) * gapMult
        let loanDate = new Date(req.body.loanDate)
        let dueDate = calculateDueDate(gap, loanDate)
        if (req.body.penaltyRate) {
            penaltyRate = req.body.penaltyRate
        }
        if (req.body.fixedPenalty) {
            fixedPenalty = req.body.fixedPenalty
        }
        const loan = {
            loaneeId: req.body.loaneeId,
            loanType: req.body.loanType,
            inceptionDate: loanDate,
            loanDate: loanDate,
            loanDueDate: dueDate,
            dueDate: dueDate,
            principal: principal,
            loanAmount: loanAmt,
            loanRate: loanRate,
            fixedLatePenalty: setDefaultValue(req.body.fixedInterestPenalty, 0),
            latePenaltyRate: setDefaultValue(req.body.latePenaltyRate, 0),
            latePenaltyRec: setDefaultValue(req.body.fixedInterestPenaltyRec, 1),
            latePenaltyRecFreq: setDefaultValue(req.body.fixedInterestPenaltyRecFreq, 1),
            gracePeriod: setDefaultValue(req.body.gracePeriodMaturity, 0),
            gracePeriodGap: setDefaultValue(req.body.gracePeriodMaturityGap, 0),

            commission: setDefaultValue(req.body.commission, 0),
            maturityGap: gap,
            maturityGapMult: gapMult,
            serviceFee: setDefaultValue(req.body.serviceFee, 0),
            insuranceFee: setDefaultValue(req.body.insuranceFee, 0),
            //repaymentPlan
            repaymentPlan: {
                penaltyRate: setDefaultValue(penaltyRate, 0),
                penaltyRateRec: setDefaultValue(req.body.penaltyRateRec, 0),
                penaltyRateRecFreq: setDefaultValue(req.body.penaltyRateRecFreq, 0),
                fixedPenalty: setDefaultValue(fixedPenalty, 0),
                fixedPenaltyRec: setDefaultValue(req.body.fixedPenaltyRec, 0),
                fixedPenaltyRecFreq: setDefaultValue(req.body.fixedPenaltyRecFreq, 0),

                repaymentCycle: setDefaultValue(req.body.repaymentCycle, 1),
                maxNoOfMonths: setDefaultValue(Number(req.body.gap), 0),
                gracePeriod: setDefaultValue(Number(req.body.gracePeriod), 0),
                gracePeriodMult: setDefaultValue(Number(req.body.gracePeriodMult), 0)

            }
        }
        //update loan amount date for the purpose of creating an account statement
        loan['amountDate'] = loan.loanDate;
        var newLoan = new LoanModel(loan);
        //Add Loan Repayment schedule
        this.loanSchedule(newLoan)
        const savedLoan = await newLoan.save();
        if (savedLoan) {
            let cashout = await Account.cashout(req, res, AdminModel)
            // console.log(cashout,"account")
            if (cashout.success) {
                res.status(200).json({
                    message: "loan approved",
                    success: true,
                    //cashout:cashout.cashout,
                    //loan: savedLoan
                });
            } else {
                res.status(400).json({
                    message: "loan declined",
                    success: true,
                });
            }
        } else {
            res.status(400).json({
                message: "loan declined",
                success: true,
                loan: savedLoan,
            });

        }

    }

    async loanSchedule(loan) {
        //loan
        //Repayment Cycle
        let cycle = Number(loan.repaymentPlan.repaymentCycle)
        let principal = Number(loan.loanAmount)
        let numberOfInstallments = loan.maturityGap / cycle
        let installment = principal / numberOfInstallments
        let dueDate = loan.inceptionDate
        for (let i = 0; i < numberOfInstallments; i++) {
            dueDate = calculateDueDate(cycle, dueDate)
            let plan = {
                installment: installment,
                balance: installment,
                fees: loan.serviceFee,
                dueDate: dueDate,
            };
            loan.repaymentPlan.paymentSchedule.push(plan)
            //dueDate=calculateDueDate(30,dueDate)
        }
    }

    calDueDate(gap, loanDate) {
        var date = new Date(loanDate)
        date.setDate(date.getDate() + Number(gap));
        return date
    }

    async viewAllLoans(req, res, LoansModel) {
        try {
            const loans = await LoansModel.find();
            if (!loans) {
                return res.status(404).send('Loans not found');
            }
            res.status(200).json({loans});
        } catch (error) {
            console.error(error);
            res.status(500);
        }
    }

    async getAllLoans(LoanModel, query) {
        let loans = await LoanModel.find(query);
        return {loans}
        //res.send({loans});
    }

    async getMaturedLoans(loanId, LoanModel) {
        let matured = await LoanModel.findOne({loanId: loanId}).select("maturedLoans").sort({dueDate: 1});
        return matured.maturedLoans
    }

    async getLoan(LoanModel, paymentModel, query) {
        let loan = await LoanModel.findOne({loanId: query});
        let repayments = await paymentModel.find({loanId: loan.loanId}).sort({paymentDate: 1});
        let maturedLoans = await this.getMaturedLoans(query, loanModel)
        let loanObj = {
            loan,
            maturedLoans,
            repayments
        }
        //console.log(loanObj)
        return loanObj
    }

    async getLoanById(query) {
        let loan = await loanModel.findOne({loanId: query})
        return loan
    }

    async getAllLoansFilter(req, res, LoanModel) {
        //challenge: getting today loans made after 00:00:00 ...??
        let query = {}
        let start = req.query.start
        let end = req.query.end
        let min = req.query.min
        let max = req.query.max
        let loaneeId = req.query.loaneeId

        if (start && end) {
            start = new Date(req.query.start)
            end = new Date(req.query.end)
            end.setHours(25, 59, 59, 999)

            query.$and = [{loanDate: {$gte: start}}, {loanDate: {$lte: end}}]
        } else if (start) {
            start = new Date(req.query.start)
            query.loanDate = {$gte: start}
        } else if (end) {
            end = new Date(req.query.end)
            query.loanDate = {$lte: end}
        } else {
            query = query
        }
        //amount
        if (min && max) {
            min = Number(req.query.min)
            max = Number(req.query.max)
            query.$nor = [{loanAmount: {$gt: max}}, {loanAmount: {$lt: min}}]
        } else if (min) {
            min = Number(req.query.min)
            query.loanAmount = {$gte: min}
        } else if (max) {
            max = Number(req.query.max)
            query.loanAmount = {$lte: max}
        } else {
            query = query
        }
        if (loaneeId) {
            query.loaneeId = loaneeId
        }
        //console.log(query)

        let loans = await LoanModel.find(query);
        return {loans}
        //res.send({loans});

    }

    async loanList(req, res, LoanModel, Loanee, loaneeModel) {

        let loans = await this.getAllLoansFilter(req, res, LoanModel)
        loans = loans.loans
        let responseHtml = "No search result found"
        let success = false
        if (loans.length > 0) {
            success = true
            //console.log(responseHtml,loans.length)

            for (let i = 0; i < loans.length; i++) {
                const loan = loans[i];
                let amt = this.calculateAmount(loan.principal, loan.loanRate)
                let loanee = await Loanee.getLoanee(loan.loaneeId, loaneeModel)
                let name = "Unknown"
                if (loanee) {
                    name = loanee.firstname + "," + loanee.lastname
                }
                responseHtml += ` 
        <tr class="cursor-arrow hover:bg-gray-100 border-b dark:border-gray-700">
            <td class="px-4 py-1">${loan.loanId}</td>
            <td id="custname" class="px-4 py-1">${name}</td>
            <td class="px-4 py-1">${this.formatDate(loan.loanDate)}</td>
            <td class="px-4 py-1">${this.formatDate(loan.dueDate)}</td>
            <td class=" px-4 py-1 text-right">${amt.loanAmount}</td>
            <td class="px-4 py-1 text-right"> ${amt.interest}</td>
            <td class="px-4 py-1 text-right"> ${amt.balance}</td>
            <td class="px-4 py-1 text-right"> ${loan.loanStatus}</td>
            <td class="px-4 py-1 flex">               
              <a href=/loans/view?loanId=${loan.loanId} class="cursor-pointer mx-2 " ">
               view                       
              </a>   
              
              <a href=/payments/new?loanId=${loan.loanId} class="cursor-pointer mx-2 " ">
              pay                        
            </a>    
            </td>
        </tr>
        `
            }
        }
        res.send({success, responseHtml})
    }


    async matureLoan() {
        let dateToday = new Date()
        let loans = await loanModel.find({
            loanDueDate: {$lt: dateToday},
            loanAmount: {$gt: 0},
            maturedLoans: {$size: 0}
        })
        //console.log(loans.length)

        if (loans.length > 0) {
            for (let i = 0; i < loans.length; i++) {
                const loan = loans[i];
                let afterGracePeriod = calculateDueDate((loan.gracePeriod * loan.gracePeriodGap), loan.dueDate)
                if (afterGracePeriod < dateToday) {
                    //update loan amount date for the purpose of creating an account statement
                    loan['amountDate'] = afterGracePeriod;
                    loan.loanStatus = 'overdue'
                    loan.dueDate = afterGracePeriod
                    loan.maturedLoans.push(
                        {
                            loanDate: loan.loanDate,
                            dueDate: loan.amountDate,
                            loanAmount: loan.loanAmount
                        }
                    )
                } else {
                    loan.dueDate = afterGracePeriod
                    loan.loanStatus = "grace period"
                }
                await loan.save()
            }
        }
    }

    async addMaturityPenalty() {
        let dateToday = new Date()
        //let maxPenaltyDate=calculateDueDate(30,loan.loanDueDate)
        let loansObj = await this.getAllLoans(loanModel, {loanDueDate: {$lt: dateToday}, loanStatus: 'overdue'})
        let loans = loansObj.loans

        if (loans) {
            for (let i = 0; i < loans.length; i++) {
                const loan = loans[i];
                //30 to be replaced by some limit default variable
                let gap = loan.latePenaltyRec * loan.latePenaltyRecFreq
                let penalty = loan.fixedLatePenalty
                let maxPenaltyDate = calculateDueDate(2, loan.loanDueDate)
                loan.loanDate = loan.dueDate
                loan.dueDate = calculateDueDate(gap, loan.dueDate)
                //loan is overdue
                // loan sholud be charged a penalty for late settlement every x (days,months) for a maximum of y (days,months) from the date of loan expiry
                if (maxPenaltyDate >= loan.dueDate) {
                    loan.loanPenalties.push({
                        penaltyDate: loan.dueDate,
                        balance: penalty,
                        penaltyAmount: penalty,
                        description: "maturity penalty"
                    })

                    loan.save()
                }
            }
        }
    }

    async calculateTotalPenalties(query) {

        let loans = await loanModel.find(query).select('loanPenalties')
        let totalPenalties = 0
        let balance = 0
        let penalties = []
        for (let i = 0; i < loans.length; i++) {
            let loanPenalties = loans[i].loanPenalties
            for (let j = 0; j < loanPenalties.length; j++) {
                let loanPenaltyObj = loanPenalties[j];
                penalties.push(loanPenaltyObj)
                if (loanPenaltyObj.balance) balance += loanPenaltyObj.balance;
                if (loanPenaltyObj.penaltyAmount) totalPenalties += loanPenaltyObj.penaltyAmount;
            }
        }
        return {totalPenalties, balance, penalties}
    }

    async calculateTotalRepaymentPenalties(query) {
        let loans = await loanModel.find(query).select('repaymentPlan')
        let totalPenalties = 0
        let balance = 0
        let installmentBalance = 0
        let penalties = []
        for (let i = 0; i < loans.length; i++) {
            let schedule = loans[i].repaymentPlan.paymentSchedule
            for (let y = 0; y < schedule.length; y++) {
                let loanPenalties = schedule[y].penalties
                installmentBalance += schedule[y].balance
                if (loanPenalties) {
                    for (let j = 0; j < loanPenalties.length; j++) {
                        let loanPenaltyObj = loanPenalties[j];
                        penalties.push(loanPenaltyObj)
                        if (loanPenaltyObj.balance) balance += loanPenaltyObj.balance;
                        if (loanPenaltyObj.penaltyAmount) totalPenalties += loanPenaltyObj.penaltyAmount;

                    }
                }


            }

        }
        return {totalPenalties, balance, installmentBalance, penalties}
    }

    async installmentDue(query) {

        let loans = await loanModel.find(query).select('repaymentPlan')
        let dateToday = new Date()
        let installmentBalance = 0
        for (let i = 0; i < loans.length; i++) {
            let schedule = loans[i].repaymentPlan.paymentSchedule
            for (let y = 0; y < schedule.length; y++) {
                // console.log(schedule[y].dueDate,dateToday)

                if (schedule[y].dueDate < dateToday) {
                    installmentBalance += schedule[y].balance
                }

            }

        }
        return installmentBalance
    }

    async getAmountDue(query) {
        let penalties = await this.calculateTotalPenalties(query)
        penalties = penalties.balance
        let repayPenalties = await this.calculateTotalRepaymentPenalties(query)
        let installmentBalance = await this.installmentDue(query)
        repayPenalties = repayPenalties.balance
        let totalDue = penalties + repayPenalties + installmentBalance

        return totalDue
    }

    calculateAmount(LAmt, Lrate) {
        let rate = Number(Lrate)
        let Amt = Number(LAmt)
        let int = LAmt * (Lrate / 100)
        let bal = int + Amt
        let balance = parseFloat(bal.toFixed(2)).toLocaleString("en-US", {minimumFractionDigits: 2,})
        let loanAmount = parseFloat(Amt.toFixed(2)).toLocaleString("en-US", {minimumFractionDigits: 2,})
        let interest = parseFloat((int).toFixed(2)).toLocaleString("en-US", {minimumFractionDigits: 2,})
        return {loanAmount, interest, balance}
    }

    defaultTo(item, def) {
        return (item) ? item : def
    }

    formatDate(Ldate) {
        const moment = require('moment')
        let date = moment(Ldate).format('DD-MM-YYYY')
        return date
    }

    formatCurrency(loanAmt) {
        let formattedAmt = parseFloat(loanAmt.toFixed(2)).toLocaleString("en-US", {
            minimumFractionDigits: 2,
        })
        return formattedAmt
    }

    getPrincipal(amt, rate) {
        return Number(amt) * 100 / (Number(rate) + 100)
    }

    /!**---------------------------------------------------
     GENERATE PDF REPORTS
     ------------------------------------------------------*!/
    //
    async modifyLoanListTemplate(template, loans, loaneeModel) {
        const moment = require('moment')
        const cheerio = require('cheerio');
        const $ = cheerio.load(template);

        // Modify elements by ID
        //$('#companyName').text(company.companyName);
        //$('#companyAddress').text("Plot No: "+company.physicalAddress+", "+company.location+", "+company.town);
        //$('#companyContact').text("Cell: "+company.cellOne+", Tel: "+company.tel+", Fax: "+company.fax);
        //$('#companyEmail').text("Email: "+company.email);
        //$('#dateToday').text("Date: "+moment(new Date()).format('DD-MM-YYYY'));
        //console.log(loans)

        let items = loans.loans
        let tRow = ""
        var totalInterest = 0
        var totalLoanAmount = 0
        var totalAmountDue = 0
        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            // Round the totalDue to two decimal places
            //totalDue = parseFloat(totalDue).toFixed(2);
            let rate = Number(item.loanRate)
            let ogAmt = (Number(item.loanAmount) * 100) / (rate + 100)
            let loanAmount = Number(ogAmt)
            let interest = Number(ogAmt * (rate / 100))
            let totalDue = Number(loanAmount) + interest

            totalAmountDue += parseFloat(totalDue)
            // console.log( typeof totalDue, typeof loanAmount)
            totalInterest += parseFloat(interest)
            totalLoanAmount += parseFloat(loanAmount)
            let loanee = await loaneeModel.findOne({loaneeId: `${item.loaneeId}`})
            tRow += `
            <tr class="text-gray-900 border-b py-6 " >
                <td  id="subtotal" class="px-4 whitespace-nowrap">${item.loanId}</td>
                <td  id="subtotal" class="px-4 whitespace-nowrap">${loanee.firstname + ", " + loanee.lastname}</td>
                <td  id="subtotal" class="px-4 text-center whitespace-nowrap">${item.maturityGap}</td>
                <td  id="subtotal" class="px-4 whitespace-nowrap">${moment(item.loanDate).format('DD-MM-YYYY')}</td>
                <td  id="subtotal" class="px-4 whitespace-nowrap">${moment(item.dueDate).format('DD-MM-YYYY')}</td>
                <td  id="subtotal" class="px-4 text-center whitespace-nowrap">${item.loanRate * 100}</td>
                <td  id="subtotal" class="px-4 text-right whitespace-nowrap">${
                parseFloat(loanAmount.toFixed(2)).toLocaleString("en-US", {
                    //style: "currency",
                    // currency: "BWP", // Replace "USD" with the appropriate currency code if needed
                    minimumFractionDigits: 2,
                })
            }</td>
                <td  id="subtotal" class="px-4 text-right whitespace-nowrap">${
                parseFloat(interest.toFixed(2)).toLocaleString("en-US", {
                    // style: "currency",
                    //currency: "BWP", // Replace "USD" with the appropriate currency code if needed
                    minimumFractionDigits: 2,
                })
            }</td>
                <td  id="subtotal" class="px-4 text-right whitespace-nowrap">${
                parseFloat(totalDue.toFixed(2)).toLocaleString("en-US", {
                    //style: "currency",
                    //currency: "BWP", // Replace "USD" with the appropriate currency code if needed
                    minimumFractionDigits: 2,
                })
            }</td>
            </tr>
        `
            // console.log(loans)
        }
        $('#totalLoanAmount').text(
            parseFloat(totalLoanAmount.toFixed(2)).toLocaleString("en-US", {
                //style: "currency",
                //currency: "BWP", // Replace "USD" with the appropriate currency code if needed
                minimumFractionDigits: 2,
            })
        );
        $('#totalInterest').text(
            parseFloat(totalInterest.toFixed(2)).toLocaleString("en-US", {
                //style: "currency",
                //currency: "BWP", // Replace "USD" with the appropriate currency code if needed
                minimumFractionDigits: 2,
            })
        );
        $('#totalAmountDue').text(
            parseFloat(totalAmountDue.toFixed(2)).toLocaleString("en-US", {
                //style: "currency",
                //currency: "BWP", // Replace "USD" with the appropriate currency code if needed
                minimumFractionDigits: 2,
            })
        );
        $('#totalLoans').text(`Total: ${items.length}`)

        $('#loans').html(tRow)
        //console.log($.html())
        return $.html();
    }

    //
    async generateLoansList(req, res, loans, loaneeModel) {
        try {
            var pdf = require('html-pdf');
            var fs = require('fs');
            var path = require('path');

            const templatePath = path.join(__dirname, '../views/components/reports/loanListTemplate.ejs');
            const html = fs.readFileSync(templatePath, 'utf8');
            var options = {
                format: 'A4',
                orientation: 'Landscape',
                base: "http://localhost:3000/img/",
            };
            //var quote=await this.getQuotationDetails(req,res,id,QuotationModel)
            // const customer = await CustomerModel.findOne({ name:`${quote.customer}` });
            // const company = await SetupModel.findOne({});
            // const companyDetails=company.companyDetails
            var template = await this.modifyLoanListTemplate(html, loans, loaneeModel);
            //console.log(loans)
            pdf.create(template, options).toFile('./public/pdf/loanList.pdf', function (err, result) {
                if (err) {
                    console.error(err);
                    return res.status(500).send('Failed to generate loan');
                } else {
                    console.log(result); // { filename: '/app/businesscard.pdf' }
                    let filePath = path.join(__dirname, '../public/pdf/loanList.pdf');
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

    /!**Loan Statement -------------- *!/
    //
    async modifyStatementTemplate(template, req, res, loaneeModel, LoanModel, loaneeId) {
        const moment = require('moment')
        const cheerio = require('cheerio');
        const $ = cheerio.load(template);

        // Modify elements by ID
        //$('#companyName').text(company.companyName);
        //$('#companyAddress').text("Plot No: "+company.physicalAddress+", "+company.location+", "+company.town);
        //$('#companyContact').text("Cell: "+company.cellOne+", Tel: "+company.tel+", Fax: "+company.fax);
        //$('#companyEmail').text("Email: "+company.email);
        //$('#dateToday').text("Date: "+moment(new Date()).format('DD-MM-YYYY'));
        //console.log(loans)
        let tRow = ""
        var totalBalance = 0
        let loane = await loaneeModel.findOne({loaneeId: `${loaneeId}`})
        if (loane) {
            let loans = await LoanModel.find({loaneeId: `${loaneeId}`})
            if (loans) {

                for (let i = 0; i < loans.length; i++) {
                    let loan = loans[i];
                    // Round the totalDue to two decimal places
                    // totalDue = parseFloat(totalDue).toFixed(2);
                    $('#loanee').text(loane.firstname + " " + loane.lastname)
                    $('#cell').text("Cell: (+267) " + loane.cell)
                    $('#email').text("Email: " + loane.email)

                    let rate = Number(loan.loanRate)
                    let ogAmt = Number(loan.principal)
                    let loanAmount = Number(ogAmt)
                    let interest = Number(ogAmt * (rate / 100))
                    //let totalDue=Number(loanAmount)+interest

                    // let loanAmount=loan.loanAmount
                    //let interest=loanAmount*loan.loanRate
                    let balance = interest + loanAmount
                    totalBalance += balance
                    tRow += `
            <tr class="text-gray-900 border-b text-xs " >
                <td  id="subtotal" class="px-4 whitespace-nowrap">${loan.loanId}</td>
                <td  id="subtotal" class="px-4 whitespace-nowrap">${moment(loan.date).format('DD-MM-YYYY')}</td>
                <td  id="subtotal" class="px-4 text-right whitespace-nowrap">${
                        parseFloat(loanAmount.toFixed(2)).toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                        })
                    }</td>
                <td  id="subtotal" class="px-4 text-right whitespace-nowrap">${
                        parseFloat(interest.toFixed(2)).toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                        })
                    }</td>
                <td  id="subtotal" class="px-4 text-right whitespace-nowrap">${
                        parseFloat(balance.toFixed(2)).toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                        })
                    }</td>                
                </td>
            </tr>
          `

                    // console.log(loans)
                }
            }


        }
        $('#totalBalance').text(
            parseFloat(totalBalance.toFixed(2)).toLocaleString("en-US", {
                minimumFractionDigits: 2,
            })
        )

        $('#statement').html(tRow)
        // console.log( typeof $.html(),11)
        return $.html();
    }

    //
    async generateLoanDebitNote(req, res, loaneeModel, LoanModel, loaneeId) {
        try {
            var pdf = require('html-pdf');
            var fs = require('fs');
            var path = require('path');

            const templatePath = path.join(__dirname, '../views/components/reports/loanStatementTemplate.ejs');
            const html = fs.readFileSync(templatePath, 'utf8');
            var options = {
                format: 'A4',
                orientation: 'Portrait',
                base: "http://localhost:3000/img/",
            };
            //var quote=await this.getQuotationDetails(req,res,id,QuotationModel)
            // const customer = await CustomerModel.findOne({ name:`${quote.customer}` });
            // const company = await SetupModel.findOne({});
            // const companyDetails=company.companyDetails
            var template = await this.modifyStatementTemplate(html, req, res, loaneeModel, LoanModel, loaneeId);
            //console.log(template,12)
            pdf.create(template, options).toFile('./public/pdf/LoanStatement.pdf', function (err, result) {
                if (err) {
                    console.error(err);
                    return res.status(500).send('Failed to generate loan');
                } else {
                    //console.log(result); // { filename: '/app/businesscard.pdf' }
                    let filePath = path.join(__dirname, '../public/pdf/LoanStatement.pdf');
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

module.exports = LoansController*/

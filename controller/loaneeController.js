const loansCtrl = require('./loansController');

const Loanee = require('../model/loanee.model');

const moment = require('moment');
const cheerio = require('cheerio');
const pdf = require('html-pdf');
const fs = require('fs');
const path = require('path');

function checkFile(file) {
    let pathVal = null;
    let name = null;
    if (file && file[0]) {
        pathVal = file[0].destination;
        name = file[0].filename;
    }
    return { path: pathVal, name };
}

exports.addNewLoanee = async (req, res) => {
    try {
        const loanee = new Loanee({
            type: req.body.type,
            salutation: req.body.salutation,
            firstname: req.body.firstname,
            lastname: req.body.lastname,
            idNo: req.body.idNo,
            nationality: req.body.nationality,
            gender: req.body.gender,
            consultant: req.body.consultant,
            dateOfBirth: req.body.dob,
            tel: req.body.tel,
            cell: req.body.cell,
            email: req.body.email,
            status: 'Active',
            dateJoined: new Date(),
            marital: req.body.marital,
            physicalAddress: req.body.physicalAddress,
            postalAddress:req.body.postalAddress,
            nextOfKin: req.body.nextOfKin,
            employmentInfo: req.body.employmentInfo,
            documents:null/* {
                consent: checkFile(req?.files['consent']),
                identification: checkFile(req?.files['identity']),
                financialStatement: checkFile(req?.files['proofOfIncome']),
                proofOfEmployment: checkFile(req?.files['confirmEmployment']),
            }*/,
        });
        const savedLoanee = await loanee.save();
        if (savedLoanee) {
            return res.status(200).json(
                {
                    success: true,
                    message: 'Loanee added successfully',
                    data:savedLoanee
                }
            );
        }
        res.status(400).json({ message: 'Record not added', success: false });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Internal server errors', success: false });
    }
};
exports.getLoanee = async (req,res) => {
    try{
        const record=await Loanee.findOne({_id:req.params.id});

        if(record){
            res.status(200).json(  {
                success: true,
                message: 'Loanee added successfully',
                data: record,
            });
        }else{
            res.status(404).json({ message: 'Loanee not found', success: false });
        }
    }catch (e) {
        res.status(500).json({
            message: 'Internal server error',
            success: false ,
            error:e.message
        });
    }

};
exports.getLoanees = async (req, res) => {
    try {
        let query = {};
        const {start, end, loaneeId, type, firstname, lastname, idNo, consultant, cell, email, status, pageNumber, pageSize
        } = req.query;

        // Date filtering
        if (start && end) {
            start = new Date(start);
            end = new Date(end);
            end.setHours(23, 59, 59, 999);
            query.dateJoined = { $gte: start, $lte: end };
        } else if (start) {
            start = new Date(start);
            query.dateJoined = { $gte: start };
        } else if (end) {
            end = new Date(end);
            query.dateJoined = { $lte: end };
        }

        // ID filter
        if (loaneeId) query.loaneeId = loaneeId;

        // Other optional filters
        if (type) query.type = type;
        if (firstname) query.firstname = { $regex: firstname, $options: 'i' };
        if (lastname) query.lastname = { $regex: lastname, $options: 'i' };
        if (idNo) query.idNo = idNo;
        if (consultant) query.consultant = { $regex: consultant, $options: 'i' };
        if (cell) query.cell = cell;
        if (email) query.email = email;
        if (status) query.status = status;

        // Pagination options
        const options = {
            page: Number(req.query.pageNumber) || 1, // mongoose-paginate-v2 is 1-indexed
            limit: Number(req.query.pageSize) || 10,
            sort: { createdAt: -1 }
        };

        console.log("Loanee Query:", query, "Options:", options,'query:',req.query);
        const loanees = await Loanee.paginate(query, options);

        if (loanees.docs.length > 0) {
            return res.status(200).json({
                success: true,
                data: loanees.docs,
                metadata: {
                    totalElements: loanees.totalDocs,
                    pageNumber: loanees.page,
                    pageSize: loanees.limit,
                    totalPages: loanees.totalPages
                }
            });
        }

        return res.status(404).json({
            success: false,
            message: "Record(s) not found.",
            data: [],
            metadata: {
                total: loanees.totalDocs,
                page: loanees.page,
                limit: loanees.limit,
                pages: loanees.totalPages
            }
        });

    } catch (error) {
        console.error("Error fetching loanees:", error);
        return res.status(500).json({
            success: false,
            message: "An error occurred while fetching loanees.",
            error: error.message,
            metadata: {
                total: 0,
                page: 0,
                limit: 10,
                pages: 0
            }
        });
    }
};
exports.updateLoanee = async (req, res) => {
    try {
        const { id } = req.params;

        // ✅ build documents object (only update if new files are provided)
      /*  const documents = {
            consent: checkFile(req?.files?.['consent']),
            identification: checkFile(req?.files?.['identity']),
            financialStatement: checkFile(req?.files?.['proofOfIncome']),
            proofOfEmployment: checkFile(req?.files?.['confirmEmployment']),
        };

        // Remove null fields to avoid overwriting existing ones
        Object.keys(documents).forEach(key => {
            if (!documents[key]) delete documents[key];
        });*/

        // ✅ Build the update object
        const updateData = {
            type: req.body.type,
            //salutation: req.body.salutation,
            //firstname: req.body.firstname,
            //lastname: req.body.lastname,
            //idNo: req.body.idNo,
            //nationality: req.body.nationality,
            //gender: req.body.gender,
            consultant: req.body.consultant,
            //dateOfBirth: req.body.dob,
            tel: req.body.tel,
            cell: req.body.cell,
            //email: req.body.email,
            marital: req.body.marital,
            physicalAddress: req.body.physicalAddress,
            postalAddress: req.body.postalAddress,
            nextOfKin: req.body.nextOfKin,
            employmentInfo: req.body.employmentInfo
        };

        // ✅ If new files uploaded, merge into existing documents
       /* if (Object.keys(documents).length > 0) {
            updateData.documents = documents;
        }*/

        const updatedLoanee = await Loanee.findByIdAndUpdate(
            id,
            { $set: updateData },
            { new: true }
        );

        if (!updatedLoanee) {
            return res.status(404).json({
                success: false,
                message: 'Loanee not found'
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Loanee updated successfully',
            data: updatedLoanee
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error:error.message
        });
    }
};

/*exports.getAllLoanees = async (req, res, LoaneeModel) => {
    const loanees = await LoaneeModel.find({});
    return { loanees };
};*/
exports.loaneesList = async (req, res, LoaneeModel) => {
    let { loanees } = await exports.getAllLoaneesFilter(req, res, LoaneeModel);
    let responseHtml = 'No search result found';
    let success = false;

    if (loanees.length > 0) {
        success = true;
        responseHtml = '';
        for (const loan of loanees) {
            responseHtml += `
        <tr class="cursor-arrow hover:bg-gray-100 border-b dark:border-gray-700">
          <td class="px-4 py-1">${loan.firstname}</td>
          <td class="px-4 py-1">${loan.lastname}</td>
          <td class="px-4 py-1">${loansCtrl.formatDate(loan.dateJoined)}</td>
          <td class="px-4 py-1">${loan.email}</td>
          <td class="px-4 py-1">${loan.cell}</td>
          <td class="px-4 py-1">${loan.tel}</td>
          <td class="px-4 py-1 flex">
            <a href=/loans/view?loanId=${loan.loaneeId} class="cursor-pointer mx-2">
              <svg aria-hidden="true" class="mr-1 -ml-1 w-5 h-5" fill="currentColor" viewbox="0 0 20 20">
                <path d="M17.414 2.586a2 2 0 00-2.828 0L7 10.172V13h2.828l7.586-7.586a2 2 0 000-2.828z" />
                <path fill-rule="evenodd" d="M2 6a2 2 0 012-2h4a1 1 0 010 2H4v10h10v-4a1 1 112 0v4a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" clip-rule="evenodd" />
              </svg>
            </a>
          </td>
        </tr>`;
        }
    }

    res.send({ success, responseHtml });
};

exports.loaneesCount = async (req, res, LoaneeModel) => {
    try {
        const count = await LoaneeModel.count({ status: 'on' });
        res.status(200).json({ count });
    } catch (error) {
        console.error(error);
        res.status(500).send('Server error');
    }
};

exports.filterLoanees = (req) => {
    const query = {};
    const { loanee, start, end, show } = req.query;

    if (loanee) query.name = loanee;
    if (show) query.status = show;
    if (start) query.totalDue = { ...query.totalDue, $gte: start };
    if (end) query.totalDue = { ...query.totalDue, $lte: end };

    return query;
};

exports.modifyLoaneeListTemplate = (template, loanees) => {
    const $ = cheerio.load(template);
    let items = loanees.loanees;
    let tRow = '';

    for (const item of items) {
        tRow += `
      <tr class="text-gray-900 border-b py-6">
        <td class="px-6 whitespace-nowrap">${item.loaneeId}</td>
        <td class="px-6 whitespace-nowrap">${item.firstname}, ${item.lastname}</td>
        <td class="px-6 whitespace-nowrap">${item.idNo}</td>
        <td class="px-6 whitespace-nowrap">${item.cell}</td>
        <td class="px-6 whitespace-nowrap">${item.email}</td>
        <td class="px-6 whitespace-nowrap">${item.address}</td>
      </tr>`;
    }

    $('#loanees').html(tRow);
    return $.html();
};

exports.generateLoaneeList = async (req, res, loanees) => {
    try {
        const templatePath = path.join(__dirname, '../views/components/reports/loaneeListTemplate.ejs');
        const html = fs.readFileSync(templatePath, 'utf8');

        const options = {
            format: 'A4',
            orientation: 'Landscape',
            base: 'http://localhost:3000/img/',
        };

        const template = exports.modifyLoaneeListTemplate(html, loanees);

        pdf.create(template, options).toFile('./public/pdf/loaneeList.pdf', (err, result) => {
            if (err) {
                console.error(err);
                return res.status(500).send('Failed to generate loanee list');
            }

            const filePath = path.join(__dirname, '../public/pdf/loaneeList.pdf');
            return res.download(filePath);
        });
    } catch (error) {
        console.error(error);
        res.status(500).send('Server error');
    }
};

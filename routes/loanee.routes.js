const express=require('express')
const router=express.Router()
const path=require('path')
//Controllers
const {getLoanee,getLoanees, addNewLoanee,updateLoanee}=require('../controller/loaneeController')


//Models
const loaneeModel=require('../model/loanee.model')
//Static file
router.use(express.static(path.join(__dirname, '../public')));

router.post('/',addNewLoanee)
router.put('/:id',updateLoanee)
router.get('/all',getLoanees)
router.get('/:id',getLoanee)


//View all loans
/*router.get('/viewList',async(req,res,next)=>{
    try {
        await loanee.loaneesList(req,res,loaneeModel) 
    } catch (error) {
        console.log(error);
    }
})
router.get('/:name', async (req, res, next) => {
    try {
      await loanee.getLoaneeByName(req, res, loaneeModel, req.params.name);
    } catch (error) {
      console.log(error);
      res.status(500).send('Internal Server Error');
    }
  });*/


  const multer=require('multer')
  const storage = multer.diskStorage({
    destination: (req, file, cb) => { cb(null, 'public/pdf/');},
    filename: (req, file, cb) => {cb(null, Date.now()+"_"+file.originalname);},
  });
  const upload=multer({storage:storage})
 

/*router.post('/add', upload.fields([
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
})*/
/*router.get('/:id',(req,res,next)=>{
    try {
        loanee.viewLoaneeById(req,res,loaneeModel)
    } catch (error) {
        console.log(error);
    }
})*/


/*router.get('/edit_status/:id',(req,res)=>{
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
})*/
/*router.get('/loaneeCount',(req,res)=>{
    try {
        loanee.loaneesCount(req,res,loaneeModel)
    } catch (error) {
        console.error(error,'from the router System')
    }
})*/
module.exports= router;